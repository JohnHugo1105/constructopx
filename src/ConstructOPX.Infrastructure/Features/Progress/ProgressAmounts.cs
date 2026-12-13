using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Progress;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Progress;

/// <summary>The latest measurement per active line, projected for aggregation in SQL. No history is materialized.</summary>
internal sealed class ProgressAmounts
{
    public Guid ProjectId { get; init; }
    public int? Division { get; init; }
    public long Net { get; init; }
    public long Gross { get; init; }
    public long EarnedNet { get; init; }
    public long EarnedGross { get; init; }
    public DateOnly? LastUpdatedOn { get; init; }
    public int Percent { get; init; }

    public static IQueryable<ProgressAmounts> AsOf(ConstructOpxDbContext db, Guid? projectId, DateOnly date)
    {
        var lines = db.Set<BudgetLine>().AsNoTracking().Where(line => line.Status == BudgetLineStatus.Active);
        var entries = db.Set<ProgressEntry>().AsNoTracking().Where(entry => entry.AsOfDate <= date);
        if (projectId is { } only)
        {
            lines = lines.Where(line => line.ProjectId == only);
            entries = entries.Where(entry => entry.ProjectId == only);
        }

        // For nonnegative amounts this integer expression implements EarnedValueCalculator.LineEarnedValue,
        // including a half centavo rounded up BEFORE summing. MoneyLimits caps the product at 10^17.
        const long basis = ProgressEntry.FullBps;
        return from line in lines
               from entry in entries.Where(entry => entry.BudgetLineId == line.Id)
                   .OrderByDescending(entry => entry.AsOfDate).ThenByDescending(entry => entry.RecordedAtUtc)
                   .ThenByDescending(entry => entry.Id).Take(1).DefaultIfEmpty()
               let percent = (int?)entry.PercentCompleteBps ?? 0
               select new ProgressAmounts
               {
                   ProjectId = line.ProjectId, Division = line.Division, Net = line.NetMinor, Gross = line.GrossMinor,
                   Percent = percent, LastUpdatedOn = (DateOnly?)entry.AsOfDate,
                   EarnedNet = (line.NetMinor * percent + basis / 2) / basis,
                   EarnedGross = (line.GrossMinor * percent + basis / 2) / basis
               };
    }
}
