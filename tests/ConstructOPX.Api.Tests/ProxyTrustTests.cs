using System.Net;
using ConstructOPX.Api.Startup;
using ConstructOPX.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace ConstructOPX.Api.Tests;

/// <summary>Which proxies the API believes about a caller's address, so a per-address limit counts the caller and never a value the caller chose.</summary>
public class ProxyTrustTests
{
    private const string Compose = "172.30.84.0/24";

    private static async Task<string> AddressSeenAsync(string connection, string? forwarded, string? trusted)
    {
        var options = new ForwardedHeadersOptions();
        ProxyTrust.Apply(options, trusted);
        using var host = await new HostBuilder().ConfigureWebHost(web => web.UseTestServer().Configure(app =>
        {
            app.Use((context, next) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(connection);
                return next();
            });
            if (options.ForwardedHeaders != ForwardedHeaders.None) app.UseForwardedHeaders(options);
            app.Run(context => context.Response.WriteAsync(context.Connection.RemoteIpAddress?.ToString() ?? "none"));
        })).StartAsync();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/");
        if (forwarded is not null) request.Headers.TryAddWithoutValidation("X-Forwarded-For", forwarded);
        return await (await host.GetTestClient().SendAsync(request)).Content.ReadAsStringAsync();
    }

    [Fact]
    public async Task A_forwarded_address_from_a_trusted_network_is_believed() =>
        Assert.Equal("203.0.113.9", await AddressSeenAsync("172.30.84.5", "203.0.113.9", Compose));

    [Fact]
    public async Task A_forwarded_address_from_an_untrusted_address_is_ignored() =>
        Assert.Equal("198.51.100.20", await AddressSeenAsync("198.51.100.20", "203.0.113.9", Compose));

    [Fact]
    public async Task A_forwarded_address_is_ignored_when_no_network_is_listed() =>
        Assert.Equal("172.30.84.5", await AddressSeenAsync("172.30.84.5", "203.0.113.9", null));

    [Fact]
    public async Task Only_one_hop_is_believed_so_a_chain_the_caller_prepended_does_not_win() =>
        Assert.Equal("10.9.9.9", await AddressSeenAsync("172.30.84.5", "203.0.113.9, 10.9.9.9", Compose));

    [Theory]
    [InlineData("0.0.0.0/0")]
    [InlineData("::/0")]
    [InlineData("0.0.0.0/4")]
    [InlineData("172.30.84.0")]
    [InlineData("not-a-network")]
    public void An_internet_wide_or_malformed_entry_is_refused(string entry) =>
        Assert.Throws<InvalidOperationException>(() => ProxyTrust.Parse(Compose + "," + entry));

    [Fact]
    public void The_api_refuses_to_start_with_an_internet_wide_network()
    {
        using var factory = new ConstructOpxApiFactory();
        using var wide = factory.WithWebHostBuilder(builder => builder.UseSetting(ProxyTrust.Setting, "0.0.0.0/0"));
        Assert.Throws<InvalidOperationException>(() => wide.CreateClient());
    }

    [Fact]
    public void The_configured_networks_reach_the_forwarded_headers_options()
    {
        using var factory = new ConstructOpxApiFactory();
        using var host = factory.WithWebHostBuilder(builder => builder.UseSetting(ProxyTrust.Setting, Compose));
        var options = host.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;
        Assert.Equal(1, options.ForwardLimit);
        Assert.Single(options.KnownIPNetworks);
    }
}
