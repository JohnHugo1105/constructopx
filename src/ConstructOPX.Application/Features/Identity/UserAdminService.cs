using ConstructOPX.Application.Common;
using ConstructOPX.Domain.Common;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Domain.Features.Identity;

namespace ConstructOPX.Application.Features.Identity;

public sealed class UserAdminService(IUserRepository users, IPasswordHasher hasher, ICurrentUser currentUser, IClock clock, IUnitOfWork unitOfWork,
    IAuditTrail audit, IOrganizationRepository organizations, ISignInThrottle throttle, IKnownAddressRepository knownAddresses)
{
    // Changes that could remove the last administrator run one at a time per server process, so two administrators removing each other
    // at the same instant can't both pass the "at least one administrator" check. (Across several servers the check can still race.)
    private static readonly SemaphoreSlim AdministratorChanges = new(1, 1);

    public async Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken cancellationToken) =>
        (await users.ListAsync(cancellationToken)).Select(IdentityMapper.ToDto).ToArray();

    public async Task<UserDto> GetAsync(Guid id, CancellationToken cancellationToken) =>
        IdentityMapper.ToDto(await users.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that user"));

    public async Task<UserDto> CreateAsync(CreateUserRequest request, CancellationToken cancellationToken)
    {
        // The same form sent twice (a quick second tap, or a retry after a dropped connection) answers with the user the first send made, before
        // the "username is taken" check would turn the retry into an error.
        var requestId = string.IsNullOrWhiteSpace(request.ClientRequestId) ? null : request.ClientRequestId.Trim();
        if (requestId is not null && await users.FindIdByClientRequestAsync(requestId, cancellationToken) is { } already)
            return await GetAsync(already, cancellationToken);

        var errors = new ValidationErrors();
        var username = User.NormalizeUsername(request.Username);
        var roles = AccessRole.None;
        try { roles = AccessRoleParser.Parse(request.Roles); }
        catch (ValidationFailedException ex) { errors.Add("roles", ex.Errors["roles"][0]); }
        foreach (var problem in PasswordPolicy.Check(request.Password, username, await CompanyNameAsync(cancellationToken))) errors.Add("password", problem);
        if (username.Length > 0 && await users.UsernameExistsAsync(username, cancellationToken))
            errors.Add("username", "That username is taken. Choose another.");
        errors.ThrowIfAny();

        var user = User.Create(Guid.NewGuid(), currentUser.TenantId, username, request.DisplayName ?? "", request.Email, hasher.Hash(request.Password!),
            roles, mustChangePassword: true, clock.UtcNow, requestId);
        users.Add(user);
        audit.Record("User.Created", nameof(User), user.Id, $"Created {user.Username} with roles {Describe(roles)}.");
        try
        {
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (DomainRuleException) when (requestId is not null)
        {
            if (await users.FindIdByClientRequestAsync(requestId, cancellationToken) is { } first)
                return await GetAsync(first, cancellationToken);
            throw;
        }
        return IdentityMapper.ToDto(user);
    }

    public async Task<UserDto> UpdateAsync(Guid id, UpdateUserRequest request, CancellationToken cancellationToken)
    {
        await AdministratorChanges.WaitAsync(cancellationToken);
        try { return await UpdateCoreAsync(id, request, cancellationToken); }
        finally { AdministratorChanges.Release(); }
    }

    private async Task<UserDto> UpdateCoreAsync(Guid id, UpdateUserRequest request, CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that user");
        ConcurrencyGuard.Ensure(user.Version, request.Version);
        var roles = AccessRoleParser.Parse(request.Roles);

        var losesAdmin = user.Roles.HasAny(AccessRole.Administrator) && !roles.HasAny(AccessRole.Administrator);
        if (losesAdmin)
        {
            if (user.Id == currentUser.UserId) throw new DomainRuleException("You can't remove your own administrator role. Ask another administrator.");
            await EnsureAnotherAdministratorAsync(user, cancellationToken);
        }

        var before = user.Roles;
        user.UpdateProfile(request.DisplayName ?? "", request.Email, clock.UtcNow);
        user.SetRoles(roles, clock.UtcNow);
        audit.Record("User.Updated", nameof(User), user.Id,
            before == roles ? $"Updated the details of {user.Username}." : $"Changed roles of {user.Username} from {Describe(before)} to {Describe(roles)}.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return IdentityMapper.ToDto(user);
    }

    public async Task<UserDto> DeactivateAsync(Guid id, CancellationToken cancellationToken)
    {
        await AdministratorChanges.WaitAsync(cancellationToken);
        try { return await DeactivateCoreAsync(id, cancellationToken); }
        finally { AdministratorChanges.Release(); }
    }

    private async Task<UserDto> DeactivateCoreAsync(Guid id, CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that user");
        if (user.Id == currentUser.UserId) throw new DomainRuleException("You can't turn off your own account.");
        if (!user.IsActive) throw new DomainRuleException("This account is already turned off.");
        if (user.IsActiveAdministrator) await EnsureAnotherAdministratorAsync(user, cancellationToken);

        user.Deactivate(clock.UtcNow);
        audit.Record("User.Deactivated", nameof(User), user.Id, $"Turned off {user.Username}.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return IdentityMapper.ToDto(user);
    }

    public async Task<UserDto> ReactivateAsync(Guid id, CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that user");
        if (user.IsActive) throw new DomainRuleException("This account is already on.");
        user.Reactivate(clock.UtcNow);
        audit.Record("User.Reactivated", nameof(User), user.Id, $"Turned on {user.Username}.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        throttle.Forget(user.Username, user.Id);
        return IdentityMapper.ToDto(user);
    }

    /// <summary>An administrator sets a temporary password; the person must choose their own at next sign-in.</summary>
    public async Task ResetPasswordAsync(Guid id, ResetPasswordRequest request, CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that user");
        var problems = PasswordPolicy.Check(request.NewPassword, user.Username, await CompanyNameAsync(cancellationToken));
        if (problems.Count > 0) throw new ValidationFailedException(new Dictionary<string, string[]> { ["newPassword"] = problems.ToArray() });

        user.ChangePassword(hasher.Hash(request.NewPassword!), mustChangeAtNextSignIn: true, clock.UtcNow);
        // A reset clears everything that could keep the person out: every wrong-password count, and the remembered addresses (a stolen
        // password may have been used from one of them).
        foreach (var known in await knownAddresses.ListForUserAsync(user.Id, cancellationToken)) knownAddresses.Remove(known);
        audit.Record("User.PasswordReset", nameof(User), user.Id, $"Set a temporary password for {user.Username}.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        throttle.Forget(user.Username, user.Id);
    }

    private async Task<string?> CompanyNameAsync(CancellationToken cancellationToken) =>
        (await organizations.FindAsync(currentUser.TenantId, cancellationToken))?.Name;

    private async Task EnsureAnotherAdministratorAsync(User user, CancellationToken cancellationToken)
    {
        if (await users.CountActiveAdministratorsAsync(cancellationToken) <= 1 && user.IsActiveAdministrator)
            throw new DomainRuleException("There must always be at least one active administrator. Make someone else an administrator first.");
    }

    private static string Describe(AccessRole roles) => string.Join(", ", AccessRoles.Split(roles).Select(AccessRoles.Label));
}
