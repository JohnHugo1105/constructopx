using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.Application.Features.Organizations;
using System.Globalization;
using System.Security.Claims;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Domain.Features.Identity;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;

namespace ConstructOPX.Api.Security;

/// <summary>
/// Checks on every request that the person behind the cookie may still sign in, still holds the same roles, and that the session has not
/// been ended (password change or reset, account turned off, signing out). A turned-off account, a changed role or a copied cookie
/// therefore stops working within seconds, not when the cookie expires. The answer is cached briefly to spare the database; the server
/// that made the change forgets it at once, so other servers behind a load balancer would take up to <c>CacheFor</c> longer. The cookie's
/// company must also match the person's company in the database, and a session is refused once it is older than the absolute lifetime
/// (<c>Session:AbsoluteLifetimeHours</c>, 12 by default) however often it was used; the cookie itself only slides for 8 hours.
/// </summary>
public static class SessionValidator
{
    private static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(15);

    public const int DefaultAbsoluteLifetimeHours = 12;

    public static async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var principal = context.Principal;
        var username = principal?.FindFirstValue(ClaimTypes.Name);
        if (principal is null || username is null || !int.TryParse(principal.FindFirstValue(ClaimNames.Roles), out var rolesInCookie))
        {
            await Reject(context);
            return;
        }

        var services = context.HttpContext.RequestServices;
        var hours = services.GetRequiredService<IConfiguration>().GetValue("Session:AbsoluteLifetimeHours", DefaultAbsoluteLifetimeHours);
        if (!long.TryParse(principal.FindFirstValue(ClaimNames.IssuedAt), NumberStyles.None, CultureInfo.InvariantCulture, out var issuedSeconds) ||
            services.GetRequiredService<IClock>().UtcNow - DateTimeOffset.FromUnixTimeSeconds(issuedSeconds) > TimeSpan.FromHours(hours))
        {
            await Reject(context);
            return;
        }

        var cache = services.GetRequiredService<IMemoryCache>();
        var state = await cache.GetOrCreateAsync($"session:{username}", async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = CacheFor;
            var user = await services.GetRequiredService<IUserRepository>().FindByUsernameAsync(username, context.HttpContext.RequestAborted);
            if (user is null) return null;
            var company = await services.GetRequiredService<IOrganizationRepository>().FindAsync(user.TenantId, context.HttpContext.RequestAborted);
            return company is null ? null : new SessionState(company.IncludedModules, company.PaidModules, company.PaidThroughUtc, user.Id, user.TenantId, user.IsActive, user.Roles, user.MustChangePassword, user.SecurityStamp.ToString("N"));
        });

        var cookieUserId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var cookieTenant = principal.FindFirstValue(ClaimNames.TenantId);
        var cookieMustChange = principal.FindFirstValue(ClaimNames.MustChangePassword) == "true";
        var cookieStamp = principal.FindFirstValue(ClaimNames.SecurityStamp);
        if (state is null || !state.IsActive || state.UserId.ToString() != cookieUserId || state.TenantId.ToString() != cookieTenant || (int)state.Roles != rolesInCookie ||
            state.MustChangePassword != cookieMustChange || !string.Equals(state.SecurityStamp, cookieStamp, StringComparison.Ordinal))
            await Reject(context);
        else
            context.HttpContext.Items[typeof(Module)] = Modules.Active(state.Included, state.Paid, state.End, services.GetRequiredService<IClock>().UtcNow);
    }

    /// <summary>Forget the cached answer for a person right after their account changes, so the change is immediate on this server.</summary>
    public static void Forget(IMemoryCache cache, string username) => cache.Remove($"session:{username}");

    private static async Task Reject(CookieValidatePrincipalContext context)
    {
        context.RejectPrincipal();
        await context.HttpContext.SignOutAsync(SessionCookies.Scheme);
    }

    private sealed record SessionState(Module Included, Module Paid, DateTimeOffset? End, Guid UserId, Guid TenantId, bool IsActive, AccessRole Roles, bool MustChangePassword, string SecurityStamp);
}
