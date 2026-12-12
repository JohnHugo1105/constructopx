using ConstructOPX.Domain.Features.Identity;

namespace ConstructOPX.Application.Features.Identity;

/// <summary>What a wrong-password count belongs to: signing in, or changing the password while signed in.</summary>
public enum ThrottleScope
{
    SignIn,
    ChangePassword
}

/// <summary>
/// Counts wrong passwords per (username, source address) and per real account, for the limits in <see cref="SignInLimits"/>. The counters are
/// short-lived and held in memory: the API is one instance, and a restart only forgives a few minutes of guesses. A username that does not
/// exist is counted exactly like one that does.
/// </summary>
public interface ISignInThrottle
{
    /// <summary>True while this address is refused for this username.</summary>
    bool IsLocked(ThrottleScope scope, string username, string address, DateTimeOffset now);

    void RecordFailure(ThrottleScope scope, string username, string address, DateTimeOffset now);

    /// <summary>A right password clears that address's count for the username.</summary>
    void RecordSuccess(ThrottleScope scope, string username, string address);

    void RecordAccountFailure(Guid userId, DateTimeOffset now);

    /// <summary>True when the account has had <see cref="SignInLimits.AccountFailuresBeforeGuard"/> wrong passwords inside the window.</summary>
    bool IsAccountGuarded(Guid userId, DateTimeOffset now);

    /// <summary>An administrator's unlock or password reset: forgets every count for the person, from every address.</summary>
    void Forget(string username, Guid userId);
}

/// <summary>The salted-hash memory of where a person has signed in from. Rows are tenant-owned and looked up by the person's id.</summary>
public interface IKnownAddressRepository
{
    Task<IReadOnlyList<KnownSignInAddress>> ListForUserAsync(Guid userId, CancellationToken cancellationToken);
    void Add(KnownSignInAddress address);
    void Remove(KnownSignInAddress address);
}
