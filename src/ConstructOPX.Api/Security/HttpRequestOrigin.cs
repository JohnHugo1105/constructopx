using ConstructOPX.Application.Common;

namespace ConstructOPX.Api.Security;

/// <summary>
/// The caller's address, read after the forwarded-headers middleware has applied the reverse proxy's X-Forwarded-For. Used for the
/// wrong-password limits, the sign-in activity entries, and the per-address rate limits.
/// </summary>
public sealed class HttpRequestOrigin(IHttpContextAccessor accessor) : IRequestOrigin
{
    public string Address => AddressOf(accessor.HttpContext);

    public static string AddressOf(HttpContext? context) => context?.Connection.RemoteIpAddress?.ToString() ?? RequestOrigins.Unknown;
}
