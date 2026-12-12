using ConstructOPX.Api.Startup;

namespace ConstructOPX.Api.Tests;

/// <summary>The documented demo password is used only when the API listens on this machine alone; a reachable host supplies its own or seeds nothing.</summary>
public class DemoSeedPolicyTests
{
    private const string Default = "documented-default";

    [Theory]
    [InlineData("http://localhost:5100")]
    [InlineData("http://127.0.0.1:5100")]
    [InlineData("http://[::1]:5100")]
    [InlineData("http://localhost:5100;https://localhost:5101")]
    public void The_default_is_used_when_every_address_is_this_machine(string url) =>
        Assert.Equal(Default, DemoSeedPolicy.Resolve(null, [url], Default));

    [Fact]
    public void No_configured_address_means_the_local_default() =>
        Assert.Equal(Default, DemoSeedPolicy.Resolve(null, [], Default));

    [Theory]
    [InlineData("http://0.0.0.0:8080")]
    [InlineData("http://+:8080")]
    [InlineData("http://*:8080")]
    [InlineData("http://[::]:8080")]
    [InlineData("http://192.168.1.20:5100")]
    [InlineData("http://demo.example.test:5100")]
    [InlineData("http://localhost:5100;http://0.0.0.0:5101")]
    public void Nothing_is_seeded_when_any_address_is_reachable_from_elsewhere(string url) =>
        Assert.Null(DemoSeedPolicy.Resolve(null, [url], Default));

    [Fact]
    public void A_password_from_the_setting_is_used_on_any_address() =>
        Assert.Equal("operator-supplied", DemoSeedPolicy.Resolve("operator-supplied", ["http://0.0.0.0:8080"], Default));

    [Fact]
    public void A_blank_setting_does_not_count_as_a_password() =>
        Assert.Null(DemoSeedPolicy.Resolve("  ", ["http://0.0.0.0:8080"], Default));
}
