using System.Text.RegularExpressions;
using ConstructOPX.Domain.Common;

namespace ConstructOPX.Domain.Features.Identity;

public sealed partial class User : AggregateRoot
{
    private User() { }

    public string Username { get; private set; } = "";
    public string DisplayName { get; private set; } = "";
    public string? Email { get; private set; }

    /// <summary>A salted, slow hash with its algorithm and cost; never the password itself.</summary>
    public string PasswordHash { get; private set; } = "";

    public AccessRole Roles { get; private set; }
    public bool IsActive { get; private set; } = true;
    public bool MustChangePassword { get; private set; }
    public DateTimeOffset? LastSignInUtc { get; private set; }

    /// <summary>
    /// Changes whenever every open session must end: a password change or reset, turning the account off, signing out. A session
    /// cookie carries the value it was issued with, so a copied cookie stops working the moment this changes.
    /// </summary>
    public Guid SecurityStamp { get; private set; } = Guid.NewGuid();

    public static string NormalizeUsername(string? username) => (username ?? "").Trim().ToLowerInvariant();

    /// <summary>The id the form sent when it created this user, so a retried create returns this user instead of making a second.</summary>
    public string? ClientRequestId { get; private set; }

    public static User Create(Guid id, Guid tenantId, string username, string displayName, string? email, string passwordHash,
        AccessRole roles, bool mustChangePassword, DateTimeOffset now, string? clientRequestId = null)
    {
        var normalized = NormalizeUsername(username);
        if (!UsernamePattern().IsMatch(normalized))
            throw new ValidationFailedException("username", "Use 3 to 64 letters, numbers, dots, dashes, underscores or @ for the username.");
        if (string.IsNullOrWhiteSpace(passwordHash)) throw new ArgumentException("A password hash is required.", nameof(passwordHash));
        if (!AccessRoles.IsValid(roles)) throw new ValidationFailedException("roles", "Choose at least one role.");

        var user = new User
        {
            Username = normalized,
            DisplayName = Guard.RequiredText(displayName, "displayName", "the person's name", 120),
            Email = Guard.OptionalText(email, "email", "the email address", 254),
            PasswordHash = passwordHash,
            Roles = roles,
            MustChangePassword = mustChangePassword,
            ClientRequestId = Guard.OptionalText(clientRequestId, "clientRequestId", "the request id", 80)
        };
        user.Initialize(id, tenantId, now);
        return user;
    }

    // Wrong-password limits are not account state: they are counted per username and source address (see SignInLimits), so
    // nobody can lock another person out of their own account.
    public void RecordSignInSuccess(DateTimeOffset now)
    {
        LastSignInUtc = now;
        Touch(now);
    }

    public void ChangePassword(string newPasswordHash, bool mustChangeAtNextSignIn, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(newPasswordHash)) throw new ArgumentException("A password hash is required.", nameof(newPasswordHash));
        PasswordHash = newPasswordHash;
        MustChangePassword = mustChangeAtNextSignIn;
        SecurityStamp = Guid.NewGuid();
        Touch(now);
    }

    /// <summary>Ends every open session of this person, on every device.</summary>
    public void EndAllSessions(DateTimeOffset now)
    {
        SecurityStamp = Guid.NewGuid();
        Touch(now);
    }

    public void UpdateProfile(string displayName, string? email, DateTimeOffset now)
    {
        DisplayName = Guard.RequiredText(displayName, "displayName", "the person's name", 120);
        Email = Guard.OptionalText(email, "email", "the email address", 254);
        Touch(now);
    }

    public void SetRoles(AccessRole roles, DateTimeOffset now)
    {
        if (!AccessRoles.IsValid(roles)) throw new ValidationFailedException("roles", "Choose at least one role.");
        Roles = roles;
        Touch(now);
    }

    public void Deactivate(DateTimeOffset now)
    {
        IsActive = false;
        SecurityStamp = Guid.NewGuid();
        Touch(now);
    }

    public void Reactivate(DateTimeOffset now)
    {
        IsActive = true;
        Touch(now);
    }

    public bool IsActiveAdministrator => IsActive && Roles.HasAny(AccessRole.Administrator);

    [GeneratedRegex("^[a-z0-9._@-]{3,64}$")]
    private static partial Regex UsernamePattern();
}
