using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using ConstructOPX.Api.Security;
using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Audit;
using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Application.Features.TimeClock;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Infrastructure.Persistence;
using ConstructOPX.TestSupport;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using static ConstructOPX.Api.Tests.Features.SignInTestKit;
using static ConstructOPX.Api.Tests.Features.TimeClockTestKit;
using static ConstructOPX.Api.Tests.Features.WorkforceTestKit;

namespace ConstructOPX.Api.Tests.Features;

/// <summary>The real clock plus a shift tests can move forward, so "15 minutes later" and "13 hours later" don't mean waiting.</summary>
public sealed class ShiftableClock : IClock
{
    private long _shiftTicks;

    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow + TimeSpan.FromTicks(Interlocked.Read(ref _shiftTicks));

    public void Advance(TimeSpan by) => Interlocked.Add(ref _shiftTicks, by.Ticks);
}

public static class SignInTestKit
{
    public const string WrongPassword = "wrong password 123";

    /// <summary>A host on the same database whose clock the test controls (seed and read data through the original factory).</summary>
    public static WebApplicationFactory<Program> WithClock(ConstructOpxApiFactory factory, ShiftableClock clock, params (string Key, string Value)[] settings) =>
        factory.WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings) builder.UseSetting(key, value);
            builder.ConfigureTestServices(services => services.AddSingleton<IClock>(clock));
        });

    public static Task<HttpResponseMessage> TryAsync(ApiClient client, string username, string password) =>
        client.PostAsync("/api/identity/sign-in", new { username, password });

    public static async Task<string> DetailAsync(HttpResponseMessage response) =>
        (await ApiClient.ProblemAsync(response)).GetProperty("detail").GetString()!;

    /// <summary>Four wrong passwords from each of <paramref name="addresses"/> addresses: under the per-address limit, over the account-wide one.</summary>
    public static async Task GuessFromManyAddressesAsync(WebApplicationFactory<Program> host, string username, int addresses)
    {
        for (var index = 1; index <= addresses; index++)
        {
            using var stranger = new ApiClient(host, $"192.0.2.{index}");
            for (var attempt = 0; attempt < 4; attempt++)
                Assert.Equal(HttpStatusCode.Unauthorized, (await TryAsync(stranger, username, WrongPassword)).StatusCode);
        }
    }
}

/// <summary>
/// Five wrong passwords lock one address for one username; nothing is locked on the account itself, so a stranger who knows a username
/// can't keep the owner out, and a made-up username is counted and answered exactly like a real one.
/// </summary>
public sealed class SignInAddressLockApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task Five_wrong_passwords_lock_that_address_for_fifteen_minutes_and_no_other_address()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var clock = new ShiftableClock();
        await using var host = WithClock(factory, clock);
        using var office = new ApiClient(host, "203.0.113.10");
        using var home = new ApiClient(host, "203.0.113.11");

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var wrong = await TryAsync(office, seeded.Username, WrongPassword);
            Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
            Assert.Contains("incorrect", await DetailAsync(wrong));
        }

        var refused = await TryAsync(office, seeded.Username, seeded.Password);
        Assert.Equal(HttpStatusCode.Unauthorized, refused.StatusCode);
        Assert.Equal("Too many attempts. Try again in 15 minutes, or ask an administrator to reset your password.", await DetailAsync(refused));

        // The owner, from another address, is not affected: a wrong password there is just a wrong password, and the right one signs in.
        Assert.Contains("incorrect", await DetailAsync(await TryAsync(home, seeded.Username, WrongPassword)));
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(home, seeded.Username, seeded.Password)).StatusCode);

        clock.Advance(TimeSpan.FromMinutes(14));
        Assert.Equal(HttpStatusCode.Unauthorized, (await TryAsync(office, seeded.Username, seeded.Password)).StatusCode);
        clock.Advance(TimeSpan.FromMinutes(2));
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(office, seeded.Username, seeded.Password)).StatusCode);
    }

    [SqlServerFact]
    public async Task An_unknown_username_is_counted_locked_and_answered_exactly_like_a_real_one()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var unknown = "nobody-" + Guid.NewGuid().ToString("N");
        using var realCaller = new ApiClient(factory, "203.0.113.20");
        using var unknownCaller = new ApiClient(factory, "203.0.113.21");

        var real = new List<(HttpStatusCode, string)>();
        var made = new List<(HttpStatusCode, string)>();
        for (var attempt = 0; attempt < 6; attempt++)
        {
            var one = await TryAsync(realCaller, seeded.Username, WrongPassword);
            real.Add((one.StatusCode, await DetailAsync(one)));
            var other = await TryAsync(unknownCaller, unknown, WrongPassword);
            made.Add((other.StatusCode, await DetailAsync(other)));
        }

        Assert.Equal(real, made);
        Assert.All(real, answer => Assert.Equal(HttpStatusCode.Unauthorized, answer.Item1));
        Assert.Equal(SignInLimits.TooManyAttempts, real[5].Item2);
        Assert.NotEqual(SignInLimits.TooManyAttempts, real[4].Item2);

        // The lock belongs to that username and address: the same address with another made-up name is a fresh count.
        using var again = new ApiClient(factory, "203.0.113.21");
        Assert.Contains("incorrect", await DetailAsync(await TryAsync(again, "nobody-" + Guid.NewGuid().ToString("N"), WrongPassword)));
    }
}

/// <summary>
/// 30 wrong passwords in 15 minutes across all addresses put a real account behind a guard: only addresses that signed in to it before
/// are let in until the window passes. The guard keys on remembered addresses, so it can't be used to keep the owner out.
/// </summary>
public sealed class SignInAccountGuardApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task The_guard_lets_a_remembered_address_in_and_refuses_a_new_one_until_the_window_passes()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var clock = new ShiftableClock();
        await using var host = WithClock(factory, clock);
        using var home = new ApiClient(host, "198.51.100.1");
        await home.SignInAsync(seeded.Username, seeded.Password);

        await GuessFromManyAddressesAsync(host, seeded.Username, 8);

        using var newcomer = new ApiClient(host, "192.0.2.99");
        var refused = await TryAsync(newcomer, seeded.Username, seeded.Password);
        Assert.Equal(HttpStatusCode.Unauthorized, refused.StatusCode);
        Assert.Equal(SignInLimits.TooManyAttempts, await DetailAsync(refused));
        using var homeAgain = new ApiClient(host, "198.51.100.1");
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(homeAgain, seeded.Username, seeded.Password)).StatusCode);

        clock.Advance(TimeSpan.FromMinutes(16));
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(newcomer, seeded.Username, seeded.Password)).StatusCode);
    }

    [SqlServerFact]
    public async Task The_guard_does_not_trust_an_address_that_was_last_seen_more_than_thirty_days_ago()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var clock = new ShiftableClock();
        await using var host = WithClock(factory, clock);
        using var home = new ApiClient(host, "198.51.100.2");
        await home.SignInAsync(seeded.Username, seeded.Password);

        clock.Advance(TimeSpan.FromDays(31));
        await GuessFromManyAddressesAsync(host, seeded.Username, 8);

        using var homeAgain = new ApiClient(host, "198.51.100.2");
        Assert.Equal(HttpStatusCode.Unauthorized, (await TryAsync(homeAgain, seeded.Username, seeded.Password)).StatusCode);
    }

    [SqlServerFact]
    public async Task An_administrators_password_reset_clears_the_address_lock_the_guard_and_the_remembered_addresses()
    {
        var admin = await TenantSeeder.CreateTenantAsync(factory);
        var target = await TenantSeeder.AddUserAsync(factory, admin.TenantId, AccessRole.Viewer);
        using var home = new ApiClient(factory, "198.51.100.3");
        await home.SignInAsync(target.Username, target.Password);
        Assert.Equal(1, await KnownAddressCountAsync(target.UserId));

        using var office = new ApiClient(factory, "203.0.113.30");
        for (var attempt = 0; attempt < 5; attempt++) await TryAsync(office, target.Username, WrongPassword);
        await GuessFromManyAddressesAsync(factory, target.Username, 8);
        using var newcomer = new ApiClient(factory, "192.0.2.98");
        Assert.Equal(SignInLimits.TooManyAttempts, await DetailAsync(await TryAsync(office, target.Username, target.Password)));
        Assert.Equal(SignInLimits.TooManyAttempts, await DetailAsync(await TryAsync(newcomer, target.Username, target.Password)));

        using var administrator = new ApiClient(factory, "203.0.113.31");
        await administrator.SignInAsync(admin.Username, admin.Password);
        var reset = await administrator.PostAsync($"/api/users/{target.UserId}/reset-password", new { newPassword = "Temporary-pass-456" });
        Assert.True(reset.IsSuccessStatusCode, await reset.Content.ReadAsStringAsync());

        Assert.Equal(0, await KnownAddressCountAsync(target.UserId));
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(office, target.Username, "Temporary-pass-456")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TryAsync(newcomer, target.Username, "Temporary-pass-456")).StatusCode);
    }

    private async Task<int> KnownAddressCountAsync(Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ConstructOpxDbContext>().Set<KnownSignInAddress>().IgnoreQueryFilters()
            .CountAsync(item => item.UserId == userId);
    }
}

/// <summary>The activity log says where a sign-in came from, and the remembered addresses are hashes, never the address itself.</summary>
public sealed class SignInAddressRecordApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task Sign_in_and_failed_sign_in_entries_carry_the_address_and_no_other_entry_does()
    {
        var admin = await TenantSeeder.CreateTenantAsync(factory);
        using var client = new ApiClient(factory, "203.0.113.50");
        await TryAsync(client, admin.Username, WrongPassword);
        await client.SignInAsync(admin.Username, admin.Password);
        await client.PostAsync<SessionDto>("/api/identity/change-password", new { currentPassword = admin.Password, newPassword = "A brand-new passphrase 42" });

        var log = await client.GetAsync<PagedResult<AuditEntryDto>>("/api/audit?includeSignIns=true");

        Assert.Equal("203.0.113.50", Assert.Single(log.Items, entry => entry.Action == "User.SignInFailed").SourceAddress);
        Assert.Equal("203.0.113.50", Assert.Single(log.Items, entry => entry.Action == "User.SignedIn").SourceAddress);
        var changed = Assert.Single(log.Items, entry => entry.Action == "User.PasswordChanged");
        Assert.Null(changed.SourceAddress);

        using var scope = factory.Services.CreateScope();
        var rows = await scope.ServiceProvider.GetRequiredService<ConstructOpxDbContext>().Set<KnownSignInAddress>().IgnoreQueryFilters()
            .Where(item => item.UserId == admin.UserId).ToListAsync();
        var stored = Assert.Single(rows);
        Assert.DoesNotContain("203.0.113.50", stored.AddressHash + stored.Salt + stored.TenantId + stored.UserId);
        Assert.True(stored.Matches("203.0.113.50"));
    }

    [SqlServerFact]
    public async Task Only_the_ten_most_recent_addresses_are_kept_per_person()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        for (var index = 1; index <= 12; index++)
        {
            using var client = new ApiClient(factory, $"203.0.113.{100 + index}");
            await client.SignInAsync(seeded.Username, seeded.Password);
        }
        using var repeat = new ApiClient(factory, "203.0.113.112");
        await repeat.SignInAsync(seeded.Username, seeded.Password);

        using var scope = factory.Services.CreateScope();
        var rows = await scope.ServiceProvider.GetRequiredService<ConstructOpxDbContext>().Set<KnownSignInAddress>().IgnoreQueryFilters()
            .Where(item => item.UserId == seeded.UserId).ToListAsync();
        Assert.Equal(10, rows.Count);
        Assert.Contains(rows, row => row.Matches("203.0.113.112"));
        Assert.DoesNotContain(rows, row => row.Matches("203.0.113.101"));
    }
}

public sealed class SessionLimitsApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task A_session_older_than_the_absolute_lifetime_is_refused_however_often_it_is_used()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var clock = new ShiftableClock();
        await using var host = WithClock(factory, clock);
        using var client = new ApiClient(host);
        await client.SignInAsync(seeded.Username, seeded.Password);
        var copy = client.SessionCookie!;

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/projects")).StatusCode);
        clock.Advance(TimeSpan.FromHours(11));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/projects")).StatusCode);
        clock.Advance(TimeSpan.FromHours(2));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/projects")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await client.ReplayAsync("/api/projects", copy));

        // Signing in again starts a fresh session.
        using var again = new ApiClient(host);
        await again.SignInAsync(seeded.Username, seeded.Password);
        Assert.Equal(HttpStatusCode.OK, (await again.GetAsync("/api/projects")).StatusCode);
    }

    [SqlServerFact]
    public async Task The_absolute_lifetime_can_be_set_in_configuration()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var clock = new ShiftableClock();
        await using var host = WithClock(factory, clock, ("Session:AbsoluteLifetimeHours", "1"));
        using var client = new ApiClient(host);
        await client.SignInAsync(seeded.Username, seeded.Password);

        clock.Advance(TimeSpan.FromMinutes(59));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/projects")).StatusCode);
        clock.Advance(TimeSpan.FromMinutes(2));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/projects")).StatusCode);
    }

    [SqlServerFact]
    public async Task A_cookie_whose_company_does_not_match_the_persons_company_is_refused()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        var otherCompany = await TenantSeeder.CreateTenantAsync(factory, company: "Other Builders");
        using var client = new ApiClient(factory);
        await client.SignInAsync(seeded.Username, seeded.Password);

        // The harness works: the same cookie re-sealed with the same company is accepted, with another company it is not.
        Assert.Equal(HttpStatusCode.OK, await client.ReplayAsync("/api/projects", Reseal(client.SessionCookie!, seeded.TenantId)));
        Assert.Equal(HttpStatusCode.Unauthorized, await client.ReplayAsync("/api/projects", Reseal(client.SessionCookie!, otherCompany.TenantId)));
    }

    /// <summary>What someone holding the cookie-signing keys could do: seal the same session with a different company id.</summary>
    private string Reseal(string cookie, Guid tenantId)
    {
        const string prefix = "constructopx.session=";
        var format = factory.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(SessionCookies.Scheme).TicketDataFormat;
        var ticket = format.Unprotect(cookie[prefix.Length..])!;
        var claims = ticket.Principal.Claims.Where(claim => claim.Type != ClaimNames.TenantId).Append(new Claim(ClaimNames.TenantId, tenantId.ToString()));
        var identity = new ClaimsIdentity(claims, SessionCookies.Scheme);
        return prefix + format.Protect(new AuthenticationTicket(new ClaimsPrincipal(identity), ticket.Properties, ticket.AuthenticationScheme));
    }
}

public sealed class ChangePasswordProtectionApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    private const string NewPassword = "A brand-new passphrase 42";

    [SqlServerFact]
    public async Task Wrong_current_passwords_are_throttled_per_address_like_sign_in()
    {
        var seeded = await TenantSeeder.CreateTenantAsync(factory);
        using var office = new ApiClient(factory, "203.0.113.60");
        using var home = new ApiClient(factory, "203.0.113.61");
        await office.SignInAsync(seeded.Username, seeded.Password);
        await home.SignInAsync(seeded.Username, seeded.Password);

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var wrong = await office.PostAsync("/api/identity/change-password", new { currentPassword = WrongPassword, newPassword = NewPassword });
            Assert.Equal(HttpStatusCode.UnprocessableEntity, wrong.StatusCode);
            Assert.Equal("That isn't your current password.", FieldError(await ApiClient.ProblemAsync(wrong), "currentPassword"));
        }

        var refused = await office.PostAsync("/api/identity/change-password", new { currentPassword = seeded.Password, newPassword = NewPassword });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
        Assert.Equal(SignInLimits.TooManyAttempts, FieldError(await ApiClient.ProblemAsync(refused), "currentPassword"));

        // The same person on another address is not held back, and the password did not change in between.
        var changed = await home.PostAsync("/api/identity/change-password", new { currentPassword = seeded.Password, newPassword = NewPassword });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
    }

    [SqlServerFact]
    public async Task A_common_password_or_one_with_the_company_name_is_refused_when_changing_or_creating()
    {
        var admin = await TenantSeeder.CreateTenantAsync(factory, company: "Test Builders");
        using var client = new ApiClient(factory);
        await client.SignInAsync(admin.Username, admin.Password);

        var common = await client.PostAsync("/api/identity/change-password", new { currentPassword = admin.Password, newPassword = "Password123" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, common.StatusCode);
        Assert.Equal(PasswordPolicy.TooCommon, FieldError(await ApiClient.ProblemAsync(common), "newPassword"));

        var company = await client.PostAsync("/api/identity/change-password", new { currentPassword = admin.Password, newPassword = "My-TestBuilders-pass-9" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, company.StatusCode);
        Assert.Equal("Don't include your company name.", FieldError(await ApiClient.ProblemAsync(company), "newPassword"));

        var created = await client.PostAsync("/api/users", new { username = TenantSeeder.Unique("common"), displayName = "Common", password = "password1234", roles = new[] { "Viewer" } });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, created.StatusCode);
        Assert.Equal(PasswordPolicy.TooCommon, FieldError(await ApiClient.ProblemAsync(created), "password"));

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/identity/change-password", new { currentPassword = admin.Password, newPassword = NewPassword })).StatusCode);
    }

    private static string FieldError(JsonElement problem, string field) => problem.GetProperty("errors").GetProperty(field)[0].GetString()!;
}

/// <summary>First-time setup outside Development needs the setup code. Each test only refuses, so the database stays empty for the next.</summary>
public sealed class SetupCodeApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    private static object Setup(string? code) =>
        new { companyName = "GSG Builders", username = "owner", displayName = "The Owner", password = TenantSeeder.Password, setupCode = code };

    [SqlServerFact]
    public async Task Setup_without_or_with_a_wrong_code_is_refused_and_the_status_asks_for_the_code()
    {
        using var client = new ApiClient(factory);

        var status = await client.GetAsync<JsonElement>("/api/identity/setup-status");
        Assert.True(status.GetProperty("needsSetup").GetBoolean());
        Assert.True(status.GetProperty("setupCodeRequired").GetBoolean());

        foreach (var code in new string?[] { null, "", "not-the-code" })
        {
            var refused = await client.PostAsync("/api/identity/bootstrap", Setup(code));
            Assert.Equal(HttpStatusCode.UnprocessableEntity, refused.StatusCode);
            Assert.StartsWith("That setup code isn't right", (await ApiClient.ProblemAsync(refused)).GetProperty("errors").GetProperty("setupCode")[0].GetString());
        }
        Assert.True((await client.GetAsync<JsonElement>("/api/identity/setup-status")).GetProperty("needsSetup").GetBoolean());
    }

    [SqlServerFact]
    public async Task The_right_code_passes_the_gate_and_reaches_the_normal_checks()
    {
        using var client = new ApiClient(factory);

        // A weak password is refused by the password rules (on the password field), which only happens once the code is accepted.
        var weak = await client.PostAsync("/api/identity/bootstrap",
            new { companyName = "GSG Builders", username = "owner", displayName = "The Owner", password = "short", setupCode = ConstructOpxApiFactory.SetupCode });

        Assert.Equal(HttpStatusCode.UnprocessableEntity, weak.StatusCode);
        var errors = (await ApiClient.ProblemAsync(weak)).GetProperty("errors");
        Assert.True(errors.TryGetProperty("password", out _));
        Assert.False(errors.TryGetProperty("setupCode", out _));
    }

    [SqlServerFact]
    public async Task With_no_code_configured_setup_is_not_offered_and_not_accepted_outside_development()
    {
        await using var noCode = factory.WithWebHostBuilder(builder => builder.UseSetting("Bootstrap:Token", ""));
        using var client = new ApiClient(noCode);

        var status = await client.GetAsync<JsonElement>("/api/identity/setup-status");
        Assert.False(status.GetProperty("needsSetup").GetBoolean());
        Assert.False(status.GetProperty("setupCodeRequired").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/identity/bootstrap", Setup(ConstructOpxApiFactory.SetupCode))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync("/api/identity/bootstrap", Setup(null))).StatusCode);
    }

    [SqlServerFact]
    public async Task In_development_setup_needs_no_code()
    {
        await using var development = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("environment", "Development");
            builder.UseSetting("Bootstrap:Token", "");
        });
        using var client = new ApiClient(development);

        var status = await client.GetAsync<JsonElement>("/api/identity/setup-status");
        Assert.True(status.GetProperty("needsSetup").GetBoolean());
        Assert.False(status.GetProperty("setupCodeRequired").GetBoolean());
        var weak = await client.PostAsync("/api/identity/bootstrap",
            new { companyName = "GSG Builders", username = "owner", displayName = "The Owner", password = "short" });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, weak.StatusCode);
        Assert.True((await ApiClient.ProblemAsync(weak)).GetProperty("errors").TryGetProperty("password", out _));
    }
}

/// <summary>The machine route's allowance per source address sits in front of the per-device one.</summary>
public sealed class DeviceAddressLimitApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task One_address_has_one_allowance_across_all_its_keys_and_a_refused_request_never_looks_up_a_key()
    {
        var (admin, _) = await SignedInAsync(factory);
        using var _a = admin;
        var project = await NewProjectAsync(admin);
        var key = (await RegisterAsync(admin, project.Id)).Key;
        await using var host = factory.WithWebHostBuilder(builder => builder.UseSetting("RateLimiting:DeviceAddressRequestsPerMinute", "5"));
        const string site = "203.0.113.70";

        // Two real requests and three with made-up keys: all inside the allowance, so each reaches authentication or the batch check.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(host, key, site)).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(host, key, site)).StatusCode);
        var lookedUp = await factory.Sql.MeasureAsync(async () => Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(host, DeviceKeys.NewKey(), site)).StatusCode));
        Assert.True(lookedUp > 0, "A made-up key inside the allowance should cost a key lookup.");
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(host, DeviceKeys.NewKey(), site)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(host, DeviceKeys.NewKey(), site)).StatusCode);

        // The sixth, with yet another made-up key (its own per-key allowance is untouched), is refused by the address allowance with no database work.
        HttpResponseMessage? over = null;
        var statements = await factory.Sql.MeasureAsync(async () => over = await SendAsync(host, DeviceKeys.NewKey(), site));
        Assert.Equal(HttpStatusCode.TooManyRequests, over!.StatusCode);
        Assert.Equal("rate_limited", (await ApiClient.ProblemAsync(over)).GetProperty("code").GetString());
        Assert.Equal(0, statements);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SendAsync(host, key, site)).StatusCode);

        // Another address has its own allowance, and the real key works from it.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await SendAsync(host, key, "203.0.113.71")).StatusCode);
    }

    private static async Task<HttpResponseMessage> SendAsync(WebApplicationFactory<Program> host, string key, string address)
    {
        using var http = host.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false, AllowAutoRedirect = false });
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/timeclock/punches")
        {
            Content = JsonContent.Create(new { punches = Array.Empty<object>() }, options: ApiClient.Json)
        };
        request.Headers.Add("X-Device-Key", key);
        request.Headers.Add("X-Forwarded-For", address);
        return await http.SendAsync(request);
    }
}
