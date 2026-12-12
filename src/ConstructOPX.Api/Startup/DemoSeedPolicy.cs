namespace ConstructOPX.Api.Startup;

/// <summary>
/// Decides whether, and with which password, the development demo data may be seeded. The documented default password is used only when
/// every address the API listens on is this machine; otherwise the operator must supply <c>Seeding:DemoPassword</c>, and without it nothing is seeded.
/// </summary>
public static class DemoSeedPolicy
{
    public const string PasswordSetting = "Seeding:DemoPassword";

    /// <summary>The password to seed with, or null when seeding must be refused.</summary>
    public static string? Resolve(string? configuredPassword, IEnumerable<string> listeningUrls, string defaultPassword)
    {
        if (!string.IsNullOrWhiteSpace(configuredPassword)) return configuredPassword;
        return ListensOnThisMachineOnly(listeningUrls) ? defaultPassword : null;
    }

    /// <summary>True when every url's host is localhost or a loopback address. No url at all means Kestrel's default, which is localhost.</summary>
    public static bool ListensOnThisMachineOnly(IEnumerable<string> listeningUrls)
    {
        foreach (var raw in listeningUrls.SelectMany(url => url.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)))
            if (!IsLoopbackHost(HostOf(raw))) return false;
        return true;
    }

    private static string HostOf(string url)
    {
        var rest = url.Contains("://", StringComparison.Ordinal) ? url[(url.IndexOf("://", StringComparison.Ordinal) + 3)..] : url;
        rest = rest.Split('/', 2)[0];
        if (rest.StartsWith('['))
        {
            var close = rest.IndexOf(']');
            return close > 0 ? rest[..(close + 1)] : rest;
        }

        var colon = rest.LastIndexOf(':');
        return colon >= 0 ? rest[..colon] : rest;
    }

    private static bool IsLoopbackHost(string host)
    {
        if (host.Equals("localhost", StringComparison.OrdinalIgnoreCase)) return true;
        var bare = host.Trim('[', ']');
        return System.Net.IPAddress.TryParse(bare, out var address) && System.Net.IPAddress.IsLoopback(address);
    }
}
