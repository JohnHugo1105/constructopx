using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Projects;
using ConstructOPX.Domain.Features.Purchasing;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Purchasing;

/// <summary>
/// What approved purchase orders have not been invoiced for yet. For each line of an approved order the open remainder is the line amount
/// minus the posted supplier invoices matched to it, never below zero (an invoice larger than the line leaves nothing open, and does not
/// reduce what other lines still owe); net and gross are worked out separately. A voided invoice stops counting as matched, so its remainder
/// returns. Draft, closed and cancelled orders commit nothing. One grouped statement however many orders and projects there are.
/// </summary>
internal sealed class PurchaseOrderCommitmentSource(ConstructOpxDbContext db) : ICommitmentSource
{
    public async Task<IReadOnlyList<ProjectAmounts>> OpenCommitmentsAsync(Guid? projectId, bool includeArchived, CancellationToken cancellationToken)
    {
        var orders = Approved();
        if (projectId is { } only) orders = orders.Where(order => order.ProjectId == only);
        if (!includeArchived)
            orders = orders.Where(order => db.Set<Project>().Any(project => project.Id == order.ProjectId && project.Status != ProjectStatus.Archived));

        var rows = await Lines(orders).GroupBy(row => row.ProjectId)
            .Select(group => new ProjectAmounts(group.Key,
                group.Sum(row => row.NetMinor > row.MatchedNet ? row.NetMinor - row.MatchedNet : 0L),
                group.Sum(row => row.GrossMinor > row.MatchedGross ? row.GrossMinor - row.MatchedGross : 0L)))
            .ToListAsync(cancellationToken);
        // A project whose lines are all fully invoiced is simply absent.
        return rows.Where(row => row.NetMinor > 0 || row.GrossMinor > 0).ToArray();
    }

    public async Task<IReadOnlyList<WorkItemAmounts>> OpenCommitmentsByWorkItemAsync(Guid projectId, CancellationToken cancellationToken)
    {
        var rows = await Lines(Approved().Where(order => order.ProjectId == projectId)).GroupBy(row => new { row.Division, row.WbsCode })
            .Select(group => new WorkItemAmounts(group.Key.Division, group.Key.WbsCode,
                group.Sum(row => row.NetMinor > row.MatchedNet ? row.NetMinor - row.MatchedNet : 0L),
                group.Sum(row => row.GrossMinor > row.MatchedGross ? row.GrossMinor - row.MatchedGross : 0L)))
            .ToListAsync(cancellationToken);
        return rows.Where(row => row.NetMinor > 0 || row.GrossMinor > 0).ToArray();
    }

    private IQueryable<PurchaseOrder> Approved() =>
        db.Set<PurchaseOrder>().AsNoTracking().Where(order => order.Status == PurchaseOrderStatus.Approved);

    /// <summary>Each line with what is invoiced against it (a scalar sum over the covering index on the cost entry's order line).</summary>
    private IQueryable<OpenLine> Lines(IQueryable<PurchaseOrder> orders) => orders.SelectMany(order => order.Lines, (order, line) => new OpenLine
    {
        ProjectId = order.ProjectId,
        Division = line.Division,
        WbsCode = line.WbsCode,
        NetMinor = line.NetMinor,
        GrossMinor = line.GrossMinor,
        MatchedNet = db.Set<CostEntry>().Where(entry => entry.PurchaseOrderLineId == line.Id && entry.Status == CostEntryStatus.Posted)
            .Sum(entry => (long?)entry.NetMinor) ?? 0L,
        MatchedGross = db.Set<CostEntry>().Where(entry => entry.PurchaseOrderLineId == line.Id && entry.Status == CostEntryStatus.Posted)
            .Sum(entry => (long?)entry.GrossMinor) ?? 0L
    });

    private sealed class OpenLine
    {
        public Guid ProjectId { get; init; }
        public int? Division { get; init; }
        public string? WbsCode { get; init; }
        public long NetMinor { get; init; }
        public long GrossMinor { get; init; }
        public long MatchedNet { get; init; }
        public long MatchedGross { get; init; }
    }
}
