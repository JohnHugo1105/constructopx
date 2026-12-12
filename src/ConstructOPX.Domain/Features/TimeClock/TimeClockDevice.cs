using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Projects;

namespace ConstructOPX.Domain.Features.TimeClock;

public enum TimeClockDeviceKind
{
    /// <summary>A tablet or PC at the gate running the kiosk page, with a keyboard-style barcode or QR scanner.</summary>
    Kiosk = 0,

    /// <summary>A dedicated time clock or its gateway, pushing scans over HTTP.</summary>
    Terminal = 1
}

public enum TimeClockDeviceStatus
{
    Active = 0,
    Revoked = 1
}

/// <summary>
/// A machine allowed to send scans for one project. It proves itself with a device key: 256 random bits shown once when the device is
/// registered or its key rotated, and stored only as a SHA-256 hash, so the database never holds a key that works. Revoking is immediate and
/// final; rotating replaces the key at once (the old one stops working).
/// </summary>
public sealed class TimeClockDevice : AggregateRoot
{
    public const int MaximumNameLength = 80;
    public const int KeyHashLength = 32;
    public const int MaximumAddressLength = 64;
    public const int MaximumAllowedNetworksLength = 500;
    public const int MaximumAllowedNetworks = 20;

    private TimeClockDevice() { }

    public string Name { get; private set; } = "";

    /// <summary>The project the device's scans count for (where it stands).</summary>
    public Guid ProjectId { get; private set; }

    public TimeClockDeviceKind Kind { get; private set; }
    public TimeClockDeviceStatus Status { get; private set; } = TimeClockDeviceStatus.Active;

    /// <summary>SHA-256 of the device key. The key itself is never stored.</summary>
    public byte[] KeyHash { get; private set; } = [];

    /// <summary>When the device last sent scans (kept to the minute; it is not a log).</summary>
    public DateTimeOffset? LastSeenAtUtc { get; private set; }

    /// <summary>The source address of the device's last accepted push (administrators only). Null before the first push.</summary>
    public string? LastSeenAddress { get; private set; }

    /// <summary>
    /// Optional: the networks (comma separated, such as <c>203.0.113.0/24, 198.51.100.7</c>) the device may send from. Null means anywhere. The key
    /// stays the credential; this limits where a copied key can be used.
    /// </summary>
    public string? AllowedNetworks { get; private set; }

    public DateTimeOffset? KeyRotatedAtUtc { get; private set; }
    public DateTimeOffset? RevokedAtUtc { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    public string? ClientRequestId { get; private set; }

    public bool IsActive => Status == TimeClockDeviceStatus.Active;

    public static TimeClockDevice Register(Guid id, Guid tenantId, string? name, Project project, TimeClockDeviceKind kind, byte[] keyHash,
        Guid createdByUserId, string? clientRequestId, DateTimeOffset now)
    {
        project.EnsureNotArchived();
        var errors = new ValidationErrors();
        string cleanName = "";
        try { cleanName = Guard.RequiredText(name, "name", "a name for the time clock (for example Main gate)", MaximumNameLength); }
        catch (ValidationFailedException ex) { errors.Add("name", ex.Errors["name"][0]); }
        if (!Enum.IsDefined(kind)) errors.Add("kind", "Choose whether this is a kiosk page or a time clock machine.");
        errors.ThrowIfAny();
        EnsureHash(keyHash);

        var device = new TimeClockDevice
        {
            Name = cleanName,
            ProjectId = project.Id,
            Kind = kind,
            KeyHash = keyHash,
            CreatedByUserId = createdByUserId,
            ClientRequestId = Guard.OptionalText(clientRequestId, "clientRequestId", "the request id", 80)
        };
        device.Initialize(id, tenantId, now);
        return device;
    }

    /// <summary>Replaces the key. The old key stops working the moment this is saved.</summary>
    public void RotateKey(byte[] keyHash, DateTimeOffset now)
    {
        if (!IsActive) throw new DomainRuleException("This time clock was revoked. Register it again to give it a new key.");
        EnsureHash(keyHash);
        KeyHash = keyHash;
        KeyRotatedAtUtc = now;
        Touch(now);
    }

    /// <summary>Sets or clears the list of networks the device may send from. Each entry is a network (203.0.113.0/24) or a single address.</summary>
    public void SetAllowedNetworks(string? networks, DateTimeOffset now)
    {
        if (!IsActive) throw new DomainRuleException("This time clock was revoked. Register it again to set where it may send from.");
        AllowedNetworks = CleanNetworks(networks);
        Touch(now);
    }

    /// <summary>True when the device has no list, or the address is inside one of its networks.</summary>
    public bool MaySendFrom(string? address)
    {
        if (AllowedNetworks is null) return true;
        if (!System.Net.IPAddress.TryParse(address, out var parsed)) return false;
        if (parsed.IsIPv4MappedToIPv6) parsed = parsed.MapToIPv4();
        return ParseNetworks(AllowedNetworks).Any(network => network.Contains(parsed));
    }

    /// <summary>The normalised list (one entry per network, comma separated), null when empty; a <c>allowedNetworks</c> validation error when an entry is not one.</summary>
    public static string? CleanNetworks(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var entries = text.Split([',', ';', ' ', '\n', '\r', '\t'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (entries.Length > MaximumAllowedNetworks)
            throw new ValidationFailedException("allowedNetworks", $"List at most {MaximumAllowedNetworks} networks.");
        var cleaned = new List<string>();
        foreach (var entry in entries)
        {
            var network = TryParseNetwork(entry) ?? throw new ValidationFailedException("allowedNetworks",
                $"\"{entry}\" is not a network. Use a network such as 203.0.113.0/24 or a single address such as 203.0.113.5, separated by commas.");
            var text2 = network.ToString();
            if (!cleaned.Contains(text2)) cleaned.Add(text2);
        }

        var joined = string.Join(", ", cleaned);
        if (joined.Length > MaximumAllowedNetworksLength) throw new ValidationFailedException("allowedNetworks", "That list is too long. Use fewer, wider networks.");
        return joined;
    }

    private static IEnumerable<System.Net.IPNetwork> ParseNetworks(string list) =>
        list.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(TryParseNetwork).OfType<System.Net.IPNetwork>();

    private static System.Net.IPNetwork? TryParseNetwork(string entry)
    {
        if (System.Net.IPNetwork.TryParse(entry, out var network)) return network;
        if (!entry.Contains('/') && System.Net.IPAddress.TryParse(entry, out var single))
        {
            if (single.IsIPv4MappedToIPv6) single = single.MapToIPv4();
            return new System.Net.IPNetwork(single, single.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 32 : 128);
        }

        return null;
    }

    /// <summary>Stops the device for good: its key is refused from the next request.</summary>
    public void Revoke(DateTimeOffset now)
    {
        if (!IsActive) throw new DomainRuleException("This time clock is already revoked.");
        Status = TimeClockDeviceStatus.Revoked;
        RevokedAtUtc = now;
        Touch(now);
    }

    private static void EnsureHash(byte[] keyHash)
    {
        if (keyHash is not { Length: KeyHashLength }) throw new ArgumentException("A device key hash is 32 bytes.", nameof(keyHash));
    }
}
