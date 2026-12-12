namespace ConstructOPX.Domain.Features.Identity;

/// <summary>
/// The wrong-password limits. They are counted per username and source address, never as a lock on the account itself, so a stranger who
/// knows a username can slow their own guessing but cannot keep the real owner out. The same counting applies to usernames that do not
/// exist, so a real and an unknown username cost the same work and read the same.
/// </summary>
public static class SignInLimits
{
    /// <summary>Wrong passwords from one address, for one username, before that address is refused for <see cref="LockDuration"/>.</summary>
    public const int MaximumFailuresPerAddress = 5;

    public static readonly TimeSpan LockDuration = TimeSpan.FromMinutes(15);

    /// <summary>
    /// Wrong passwords for one real account, from every address together, inside <see cref="AccountWindow"/>. Past it, only addresses
    /// that already signed in to that account (see <see cref="KnownSignInAddress"/>) may try until the window passes.
    /// </summary>
    public const int AccountFailuresBeforeGuard = 30;

    public static readonly TimeSpan AccountWindow = TimeSpan.FromMinutes(15);

    /// <summary>An address counts as known for this long after its last successful sign-in.</summary>
    public static readonly TimeSpan KnownAddressMemory = TimeSpan.FromDays(30);

    /// <summary>The most recent addresses remembered per person.</summary>
    public const int KnownAddressesPerUser = 10;

    /// <summary>What the person is told. It does not say which limit applied.</summary>
    public const string TooManyAttempts = "Too many attempts. Try again in 15 minutes, or ask an administrator to reset your password.";
}
