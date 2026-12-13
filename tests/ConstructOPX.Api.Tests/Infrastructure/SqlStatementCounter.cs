using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace ConstructOPX.Api.Tests.Infrastructure;

/// <summary>
/// Counts the SQL commands EF runs. Use <see cref="Measure"/> around one request to learn how many statements it cost, then assert the
/// number is the same for a small and a large data set.
/// </summary>
public sealed class SqlStatementCounter : DbCommandInterceptor
{
    private int _count;
    private long _reads;

    public int Count => Volatile.Read(ref _count);
    // Includes the unsuccessful Read at the end of a result. Compare the same requests at different volumes.
    public long Reads => Interlocked.Read(ref _reads);

    public override InterceptionResult DataReaderDisposing(DbCommand command, DataReaderDisposingEventData eventData, InterceptionResult result)
    {
        Interlocked.Add(ref _reads, eventData.ReadCount);
        return result;
    }

    public async Task<int> MeasureAsync(Func<Task> action)
    {
        var before = Count;
        await action();
        return Count - before;
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData,
        InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref _count);
        return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData,
        InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref _count);
        return base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
    }
}
