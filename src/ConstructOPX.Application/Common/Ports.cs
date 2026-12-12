using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.Domain.Features.Identity;

namespace ConstructOPX.Application.Common;

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

/// <summary>Who is making the request. Services take the tenant and the person from here, never from the request body.</summary>
public interface ICurrentUser
{
    bool IsAuthenticated { get; }
    Guid UserId { get; }
    Guid TenantId { get; }
    string UserName { get; }
    string DisplayName { get; }
    AccessRole Roles { get; }
    Module Grants => Module.None;
    string? CorrelationId { get; }
}

/// <summary>Saves everything the use case changed in one transaction. Stale saves surface as a concurrency conflict.</summary>
public interface IUnitOfWork
{
    Task SaveChangesAsync(CancellationToken cancellationToken = default);

    /// <summary>
    /// Runs a read, its dependent writes, and the audit entry they record as one serializable transaction. The operation may run again
    /// after a transient database failure, so load its inputs and stage its changes inside the operation.
    /// </summary>
    Task<T> ExecuteSerializableAsync<T>(Func<CancellationToken, Task<T>> operation, CancellationToken cancellationToken);
}

/// <summary>Adds a line to the audit trail. The line is saved together with the change it describes, or not at all.</summary>
public interface IAuditTrail
{
    /// <summary>Records an action by the signed-in person in their organization.</summary>
    void Record(string action, string entityType, Guid entityId, string summary);

    /// <summary>Records an action when nobody is signed in yet (first-time setup, sign-in).</summary>
    /// <param name="sourceAddress">Where the request came from. Only sign-in and failed sign-in entries carry it.</param>
    void RecordAs(Guid tenantId, Guid? userId, string userName, string action, string entityType, Guid entityId, string summary,
        string? sourceAddress = null);
}

public interface IPasswordHasher
{
    string Hash(string password);

    /// <summary>
    /// Checks a password against a stored hash in constant time. A null hash (no such account) is checked against a precomputed dummy
    /// hash, so an unknown username takes as long as a wrong password and the two can't be told apart by timing.
    /// </summary>
    bool Verify(string? passwordHash, string password);
}

/// <summary>Where the current request came from, after the reverse proxy's forwarded address has been applied.</summary>
public interface IRequestOrigin
{
    /// <summary>The caller's address as text, or <c>unknown</c> when the server could not tell.</summary>
    string Address { get; }
}

public static class RequestOrigins
{
    /// <summary>The address text when the server could not tell where a request came from.</summary>
    public const string Unknown = "unknown";
}
