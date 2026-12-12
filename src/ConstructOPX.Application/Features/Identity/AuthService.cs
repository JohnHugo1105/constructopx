using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Domain.Features.Organizations;

namespace ConstructOPX.Application.Features.Identity;

/// <summary>
/// Sign-in, the first-time setup, and "who am I". The retired desktop app compared plain-text passwords, never locked an account,
/// opened with no sign-in at all, and let anyone at the login screen create an administrator.
/// </summary>
public sealed class AuthService(IUserRepository users, IOrganizationRepository organizations, IKnownAddressRepository knownAddresses,
    IPasswordHasher hasher, IClock clock, IUnitOfWork unitOfWork, IAuditTrail audit, ICurrentUser currentUser, ISignInThrottle throttle,
    IRequestOrigin origin)
{
    private static readonly SemaphoreSlim BootstrapLock = new(1, 1);

    // One message for an unknown name and a wrong password, so the sign-in page can't be used to find out which usernames exist.
    // The refusal after too many tries is one more message that does not say whether the address, the account or neither is the reason.
    private const string GenericFailure = "The username or password is incorrect. Check them and try again, or ask an administrator.";

    public async Task<SignedInSession> SignInAsync(SignInRequest request, CancellationToken cancellationToken)
    {
        var username = User.NormalizeUsername(request.Username);
        var password = request.Password ?? "";
        var address = origin.Address;
        var now = clock.UtcNow;

        var user = username.Length == 0 ? null : await users.FindByUsernameAsync(username, cancellationToken);
        var locked = throttle.IsLocked(ThrottleScope.SignIn, username, address, now);
        var refused = user is null || locked ||
            (throttle.IsAccountGuarded(user.Id, now) && !await IsKnownAddressAsync(user, address, now, cancellationToken));

        // An unknown name, an address that is locked, and an account under a distributed attack that this address has never signed in
        // to all spend the same time as a real check (the hasher takes a dummy hash for no account) and are counted the same way.
        if (refused)
        {
            hasher.Verify(user?.PasswordHash, password);
            if (locked || user is not null) throw new AuthenticationFailedException(SignInLimits.TooManyAttempts);

            throttle.RecordFailure(ThrottleScope.SignIn, username, address, now);
            // A wrong password for a real account also saves an activity entry. Make a database round trip here too, so the two
            // answers do not differ by a visible amount of time.
            await users.AnyUserAsync(cancellationToken);
            throw new AuthenticationFailedException(GenericFailure);
        }

        if (!hasher.Verify(user!.PasswordHash, password))
        {
            throttle.RecordFailure(ThrottleScope.SignIn, username, address, now);
            throttle.RecordAccountFailure(user.Id, now);
            audit.RecordAs(user.TenantId, user.Id, user.Username, "User.SignInFailed", nameof(User), user.Id, "A wrong password was entered.", address);
            await unitOfWork.SaveChangesAsync(cancellationToken);
            throw new AuthenticationFailedException(GenericFailure);
        }

        if (!user.IsActive) throw new AuthenticationFailedException("This account is turned off. Ask an administrator to turn it back on.");

        throttle.RecordSuccess(ThrottleScope.SignIn, username, address);
        user.RecordSignInSuccess(now);
        await RememberAddressAsync(user, address, now, cancellationToken);
        audit.RecordAs(user.TenantId, user.Id, user.Username, "User.SignedIn", nameof(User), user.Id, "Signed in.", address);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await BuildSignedInAsync(user, cancellationToken);
    }

    private async Task<bool> IsKnownAddressAsync(User user, string address, DateTimeOffset now, CancellationToken cancellationToken) =>
        (await knownAddresses.ListForUserAsync(user.Id, cancellationToken)).Any(known => known.IsRecent(now) && known.Matches(address));

    /// <summary>Remembers the address (as a salted hash) and keeps only the most recent few per person. Saved with the sign-in.</summary>
    private async Task RememberAddressAsync(User user, string address, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (address == RequestOrigins.Unknown) return;
        var known = (await knownAddresses.ListForUserAsync(user.Id, cancellationToken)).ToList();
        var same = known.FirstOrDefault(item => item.Matches(address));
        if (same is not null) same.Seen(now);
        else
        {
            var added = KnownSignInAddress.Create(user.TenantId, user.Id, address, now);
            knownAddresses.Add(added);
            known.Add(added);
        }
        foreach (var old in known.OrderByDescending(item => item.LastSeenUtc).Skip(SignInLimits.KnownAddressesPerUser))
            knownAddresses.Remove(old);
    }

    /// <summary>Creates the organization and its first administrator. Allowed exactly once, while the system has no users.</summary>
    public async Task<SignedInSession> BootstrapAsync(BootstrapRequest request, CancellationToken cancellationToken)
    {
        // One at a time per process, so two simultaneous setup requests can't both see an empty system and each create a company and an
        // administrator. (Across several servers the first-time-setup switch, which is on only for the first start, is the guard.)
        await BootstrapLock.WaitAsync(cancellationToken);
        try
        {
            return await BootstrapCoreAsync(request, cancellationToken);
        }
        finally
        {
            BootstrapLock.Release();
        }
    }

    private async Task<SignedInSession> BootstrapCoreAsync(BootstrapRequest request, CancellationToken cancellationToken)
    {
        if (await users.AnyUserAsync(cancellationToken))
            throw new DomainRuleException("This system is already set up. Sign in with your account instead.");

        var username = User.NormalizeUsername(request.Username);
        var problems = PasswordPolicy.Check(request.Password, username, request.CompanyName);
        if (problems.Count > 0) throw new ValidationFailedException(new Dictionary<string, string[]> { ["password"] = problems.ToArray() });

        var now = clock.UtcNow;
        var organization = Organization.Create(Guid.NewGuid(), request.CompanyName ?? "", now);
        var admin = User.Create(Guid.NewGuid(), organization.Id, username, request.DisplayName ?? "", null, hasher.Hash(request.Password!),
            AccessRole.Administrator, mustChangePassword: false, now);

        organizations.Add(organization);
        users.Add(admin);
        audit.RecordAs(organization.Id, admin.Id, admin.Username, "System.SetUp", nameof(Organization), organization.Id,
            $"{organization.Name} was set up with {admin.Username} as the first administrator.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await BuildSignedInAsync(admin, cancellationToken);
    }

    /// <summary>True while the system has no users, so the web app offers first-time setup instead of sign-in.</summary>
    public async Task<bool> NeedsSetupAsync(CancellationToken cancellationToken) => !await users.AnyUserAsync(cancellationToken);

    public async Task<SessionDto> GetSessionAsync(CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(currentUser.UserId, cancellationToken) ?? throw new NotFoundException("your account");
        return await BuildSessionAsync(user, cancellationToken);
    }

    /// <summary>Signing out ends the person's sessions on every device, so a copied cookie is worthless from then on.</summary>
    public async Task SignOutAsync(CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(currentUser.UserId, cancellationToken);
        if (user is null) return;
        user.EndAllSessions(clock.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }

    /// <summary>Changes the person's own password, ends their other sessions, and returns the new session for the current device.</summary>
    public async Task<SignedInSession> ChangePasswordAsync(ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        var user = await users.GetAsync(currentUser.UserId, cancellationToken) ?? throw new NotFoundException("your account");
        var address = origin.Address;
        var now = clock.UtcNow;

        // Someone holding a stolen session guesses the current password here, so wrong ones are counted like at sign-in (per person and
        // address). The hash is checked even when refused, so a refusal takes as long as an answer.
        var currentIsRight = hasher.Verify(user.PasswordHash, request.CurrentPassword ?? "");
        if (throttle.IsLocked(ThrottleScope.ChangePassword, user.Username, address, now))
            throw new ValidationFailedException("currentPassword", SignInLimits.TooManyAttempts);

        var errors = new ValidationErrors();
        if (currentIsRight) throttle.RecordSuccess(ThrottleScope.ChangePassword, user.Username, address);
        else
        {
            throttle.RecordFailure(ThrottleScope.ChangePassword, user.Username, address, now);
            errors.Add("currentPassword", "That isn't your current password.");
        }
        var company = (await organizations.FindAsync(user.TenantId, cancellationToken))?.Name;
        var problems = PasswordPolicy.Check(request.NewPassword, user.Username, company);
        foreach (var problem in problems) errors.Add("newPassword", problem);
        if (problems.Count == 0 && request.NewPassword == request.CurrentPassword) errors.Add("newPassword", "Choose a password you haven't used just now.");
        errors.ThrowIfAny();

        user.ChangePassword(hasher.Hash(request.NewPassword!), mustChangeAtNextSignIn: false, now);
        audit.Record("User.PasswordChanged", nameof(User), user.Id, "Changed their own password.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return await BuildSignedInAsync(user, cancellationToken);
    }

    private async Task<SignedInSession> BuildSignedInAsync(User user, CancellationToken cancellationToken) =>
        new(await BuildSessionAsync(user, cancellationToken), user.SecurityStamp);

    private async Task<SessionDto> BuildSessionAsync(User user, CancellationToken cancellationToken)
    {
        var organization = await organizations.FindAsync(user.TenantId, cancellationToken) ?? throw new NotFoundException("your organization");
        var grants = organization.ActiveModules(clock.UtcNow);
        var permissions = Permissions.All.Where(permission => Permissions.IsAllowed(user.Roles, permission) && grants.Allows(permission)).Order().ToArray();
        return new SessionDto(user.Id, user.TenantId, user.Username, user.DisplayName,
            AccessRoles.Split(user.Roles).Select(role => role.ToString()).ToArray(), permissions, user.MustChangePassword, organization.Name,
            organization.CurrencyCode, organization.TimeZoneId, organization.VatRateBps);
    }
}
