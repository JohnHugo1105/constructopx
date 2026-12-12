namespace ConstructOPX.Api.Security;

public static class ClaimNames
{
    public const string TenantId = "constructopx:tenant";
    public const string DisplayName = "constructopx:display";
    public const string Roles = "constructopx:roles";
    public const string MustChangePassword = "constructopx:must-change-password";
    public const string SecurityStamp = "constructopx:stamp";

    /// <summary>When the session was issued (unix seconds). The session is refused once it is older than the absolute lifetime, however often it is used.</summary>
    public const string IssuedAt = "constructopx:issued";
}
