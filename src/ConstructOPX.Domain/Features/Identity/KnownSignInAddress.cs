using System.Security.Cryptography;
using System.Text;

namespace ConstructOPX.Domain.Features.Identity;

/// <summary>
/// A source address a person has signed in from, kept only as a salted hash (the address itself is never stored here). It exists for one
/// purpose: while a real account is under a distributed password-guessing attack, these are the only addresses still let in, so an attacker
/// cannot use the guard to lock the owner out. Each row has its own random salt, which is why a person's few rows are all loaded and compared.
/// </summary>
public sealed class KnownSignInAddress
{
    private KnownSignInAddress() { }

    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid UserId { get; private set; }
    public string Salt { get; private set; } = "";
    public string AddressHash { get; private set; } = "";
    public DateTimeOffset LastSeenUtc { get; private set; }

    public static KnownSignInAddress Create(Guid tenantId, Guid userId, string address, DateTimeOffset now)
    {
        if (tenantId == Guid.Empty) throw new ArgumentException("A known address needs an organization.", nameof(tenantId));
        var salt = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        return new KnownSignInAddress
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            UserId = userId,
            Salt = salt,
            AddressHash = Hash(salt, address),
            LastSeenUtc = now
        };
    }

    public bool Matches(string address) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(AddressHash), Encoding.ASCII.GetBytes(Hash(Salt, address)));

    public bool IsRecent(DateTimeOffset now) => now - LastSeenUtc <= SignInLimits.KnownAddressMemory;

    public void Seen(DateTimeOffset now) => LastSeenUtc = now;

    private static string Hash(string salt, string address) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(salt + "|" + address)));
}
