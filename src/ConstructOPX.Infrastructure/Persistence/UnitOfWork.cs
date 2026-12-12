using System.Data;
using ConstructOPX.Application.Common;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Audit;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace ConstructOPX.Infrastructure.Persistence;

/// <summary>Saves in one transaction and turns database failures into messages a person can act on, never SQL text.</summary>
public sealed class UnitOfWork(ConstructOpxDbContext db) : IUnitOfWork
{
    private const int DuplicateKey = 2601;
    private const int UniqueConstraint = 2627;

    public Task<T> ExecuteSerializableAsync<T>(Func<CancellationToken, Task<T>> operation, CancellationToken cancellationToken)
    {
        var retry = false;
        var auditId = Guid.Empty;
        return db.Database.CreateExecutionStrategy().ExecuteInTransactionAsync<T>(
            async ct =>
            {
                if (retry) db.ChangeTracker.Clear();
                retry = true;
                auditId = Guid.Empty;
                var previousAuditIds = db.ChangeTracker.Entries<AuditEntry>().Select(entry => entry.Entity.Id).ToHashSet();
                var result = await operation(ct);
                // A connection failure during commit is ambiguous. A new audit entry proves this attempt committed in full.
                auditId = db.ChangeTracker.Entries<AuditEntry>().Where(entry => entry.State == EntityState.Unchanged)
                    .Select(entry => entry.Entity.Id).FirstOrDefault(id => !previousAuditIds.Contains(id));
                return result;
            },
            ct => auditId == Guid.Empty
                ? Task.FromResult(false)
                : db.Set<AuditEntry>().AsNoTracking().AnyAsync(entry => entry.Id == auditId, ct),
            IsolationLevel.Serializable,
            cancellationToken);
    }

    public async Task SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConcurrencyConflictException();
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: DuplicateKey or UniqueConstraint })
        {
            throw new DomainRuleException("That already exists. Check for a duplicate, or reload the page and try again.");
        }
    }
}
