using System.Net;
using Microsoft.AspNetCore.HttpOverrides;

namespace ConstructOPX.Api.Startup;

/// <summary>
/// Which proxies the API believes about a caller's address and scheme. The sign-in limits, the activity log and the time clock address
/// check all read the connection's address, which behind the reverse proxy is the proxy's. With <c>Proxy:TrustedNetworks</c> set
/// (for example the compose network, <c>172.30.84.0/24</c>), the single <c>X-Forwarded-For</c> and <c>X-Forwarded-Proto</c> value written by
/// a connection from inside those networks is believed. With nothing listed the headers are ignored, so a caller can never choose the
/// address it is counted under. A malformed or internet-wide entry stops the start rather than trusting nothing (or everything) quietly.
/// </summary>
public static class ProxyTrust
{
    public const string Setting = "Proxy:TrustedNetworks";

    /// <summary>Applies the listed networks to the options; leaves them switched off (<see cref="ForwardedHeaders.None"/>) when none are listed.</summary>
    public static void Apply(ForwardedHeadersOptions options, string? trustedNetworks)
    {
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        var networks = Parse(trustedNetworks);
        if (networks.Count == 0)
        {
            options.ForwardedHeaders = ForwardedHeaders.None;
            return;
        }

        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        // One hop: the web container's nginx writes the address and replaces whatever the caller sent.
        options.ForwardLimit = 1;
        foreach (var network in networks) options.KnownIPNetworks.Add(network);
    }

    /// <summary>Reads the comma, semicolon or space separated list; throws <see cref="InvalidOperationException"/> naming a bad entry.</summary>
    public static IReadOnlyList<System.Net.IPNetwork> Parse(string? trustedNetworks)
    {
        var result = new List<System.Net.IPNetwork>();
        if (string.IsNullOrWhiteSpace(trustedNetworks)) return result;
        foreach (var entry in trustedNetworks.Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!System.Net.IPNetwork.TryParse(entry, out var network))
                throw new InvalidOperationException($"{Setting} has \"{entry}\", which is not a network such as 172.30.84.0/24.");
            // A proxy lives on a private network. Anything near "the whole internet" would let any caller choose its own address.
            var minimumPrefix = network.BaseAddress.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 8 : 16;
            if (network.PrefixLength < minimumPrefix)
                throw new InvalidOperationException($"{Setting} has \"{entry}\", which is far too wide. List the proxy's own network, not the internet.");
            result.Add(network);
        }

        return result;
    }
}
