using System.Collections.Concurrent;
using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Domain.Features.Identity;

namespace ConstructOPX.Infrastructure.Features.Identity;

/// <summary>
/// Wrong-password counters held in memory. The API is a single-instance monolith and its request rate limiter is in memory too, so a
/// restart only forgives a few minutes of guesses and nothing is lost that matters. Entries expire by themselves and are swept
/// now and then, so guesses at made-up usernames can't grow memory without bound.
/// </summary>
public sealed class InMemorySignInThrottle : ISignInThrottle
{
    private const int SweepAbove = 5000;

    private readonly ConcurrentDictionary<string, AddressCount> _addresses = new();
    private readonly ConcurrentDictionary<Guid, Queue<DateTimeOffset>> _accounts = new();
    private long _lastSweepTicks;

    public bool IsLocked(ThrottleScope scope, string username, string address, DateTimeOffset now) =>
        _addresses.TryGetValue(KeyOf(scope, username, address), out var count) && count.IsLocked(now);

    public void RecordFailure(ThrottleScope scope, string username, string address, DateTimeOffset now)
    {
        Sweep(now);
        _addresses.GetOrAdd(KeyOf(scope, username, address), _ => new AddressCount()).Fail(now);
    }

    public void RecordSuccess(ThrottleScope scope, string username, string address) =>
        _addresses.TryRemove(KeyOf(scope, username, address), out _);

    public void RecordAccountFailure(Guid userId, DateTimeOffset now)
    {
        var failures = _accounts.GetOrAdd(userId, _ => new Queue<DateTimeOffset>());
        lock (failures)
        {
            Trim(failures, now);
            failures.Enqueue(now);
        }
    }

    public bool IsAccountGuarded(Guid userId, DateTimeOffset now)
    {
        if (!_accounts.TryGetValue(userId, out var failures)) return false;
        lock (failures)
        {
            Trim(failures, now);
            return failures.Count >= SignInLimits.AccountFailuresBeforeGuard;
        }
    }

    public void Forget(string username, Guid userId)
    {
        _accounts.TryRemove(userId, out _);
        foreach (var scope in Enum.GetValues<ThrottleScope>())
        {
            var prefix = $"{scope}|{username}|";
            foreach (var key in _addresses.Keys.Where(key => key.StartsWith(prefix, StringComparison.Ordinal))) _addresses.TryRemove(key, out _);
        }
    }

    // A username holds no "|" (letters, digits and . _ @ - only), and an address may hold ":" but never "|", so the key is unambiguous.
    private static string KeyOf(ThrottleScope scope, string username, string address) => $"{scope}|{username}|{address}";

    private static void Trim(Queue<DateTimeOffset> failures, DateTimeOffset now)
    {
        while (failures.Count > 0 && now - failures.Peek() >= SignInLimits.AccountWindow) failures.Dequeue();
    }

    private void Sweep(DateTimeOffset now)
    {
        if (_addresses.Count < SweepAbove || now.UtcTicks - Interlocked.Read(ref _lastSweepTicks) < TimeSpan.TicksPerMinute) return;
        Interlocked.Exchange(ref _lastSweepTicks, now.UtcTicks);
        foreach (var (key, count) in _addresses)
            if (count.IsStale(now)) _addresses.TryRemove(key, out _);
        foreach (var (userId, failures) in _accounts)
        {
            lock (failures)
            {
                Trim(failures, now);
                if (failures.Count == 0) _accounts.TryRemove(userId, out _);
            }
        }
    }

    private sealed class AddressCount
    {
        private int _failures;
        private DateTimeOffset _windowStart;
        private DateTimeOffset _lockedUntil;

        public bool IsLocked(DateTimeOffset now)
        {
            lock (this) return _lockedUntil > now;
        }

        public bool IsStale(DateTimeOffset now)
        {
            lock (this) return _lockedUntil <= now && now - _windowStart >= SignInLimits.LockDuration;
        }

        public void Fail(DateTimeOffset now)
        {
            lock (this)
            {
                if (_lockedUntil > now) return; // attempts made while refused are not counted
                if (_failures == 0 || now - _windowStart >= SignInLimits.LockDuration)
                {
                    _failures = 0;
                    _windowStart = now;
                }
                if (++_failures >= SignInLimits.MaximumFailuresPerAddress)
                {
                    _lockedUntil = now + SignInLimits.LockDuration;
                    _failures = 0;
                }
            }
        }
    }
}
