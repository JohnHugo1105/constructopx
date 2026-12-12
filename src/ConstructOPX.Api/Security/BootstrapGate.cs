using System.Security.Cryptography;
using System.Text;

namespace ConstructOPX.Api.Security;

/// <summary>What first-time setup is doing on this installation.</summary>
public enum SetupMode
{
    /// <summary>Switched off (the default): setup is neither offered nor accepted.</summary>
    Off,

    /// <summary>Development: setup is open, with no code, so a developer's first run stays a few clicks.</summary>
    Open,

    /// <summary>Outside Development: setup needs the setup code (<c>Bootstrap:Token</c>).</summary>
    NeedsCode,

    /// <summary>Switched on outside Development but no code is configured, so setup is not offered at all rather than left open to whoever calls first.</summary>
    NotConfigured
}

public static class BootstrapGate
{
    public static SetupMode ModeOf(IConfiguration configuration, IHostEnvironment environment)
    {
        if (!configuration.GetValue("Bootstrap:Enabled", false)) return SetupMode.Off;
        if (environment.IsDevelopment()) return SetupMode.Open;
        return string.IsNullOrWhiteSpace(configuration["Bootstrap:Token"]) ? SetupMode.NotConfigured : SetupMode.NeedsCode;
    }

    /// <summary>Compares the supplied code with the configured one in constant time (both are hashed first, so length does not leak either).</summary>
    public static bool CodeMatches(IConfiguration configuration, string? supplied)
    {
        var expected = configuration["Bootstrap:Token"];
        if (string.IsNullOrWhiteSpace(expected) || string.IsNullOrEmpty(supplied)) return false;
        return CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(expected)), SHA256.HashData(Encoding.UTF8.GetBytes(supplied.Trim())));
    }

    public static void WarnIfNotConfigured(WebApplication app)
    {
        if (ModeOf(app.Configuration, app.Environment) == SetupMode.NotConfigured)
            app.Logger.LogWarning("First-time setup is switched on (Bootstrap:Enabled) but no setup code is set (Bootstrap:Token, or " +
                "CONSTRUCTOPX_BOOTSTRAP_TOKEN), so setup is not offered. Set a code to create the first administrator (docs/operations/deployment.md).");
    }
}
