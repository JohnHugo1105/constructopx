using ConstructOPX.Application.Features.Purchasing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Purchasing;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Purchasing;

/// <summary>
/// The budget's planned items under a few work item codes, with what was bought of each: the quantity on recorded costs plus what approved
/// orders still have to be billed for, so nothing is counted twice. Three grouped statements, however many lines the project has.
/// </summary>
internal sealed class PlannedItemReader(ConstructOpxDbContext db) : IPlannedItemReader
{
    public async Task<IReadOnlyList<PlannedItem>> ListAsync(Guid projectId, IReadOnlyCollection<string> wbsCodes, CancellationToken cancellationToken)
    {
        var planned = await db.Set<BudgetLine>().AsNoTracking()
            .Where(line => line.ProjectId == projectId && line.Status == BudgetLineStatus.Active && line.WbsCode != null && wbsCodes.Contains(line.WbsCode))
            .GroupBy(line => new { line.WbsCode, line.Description, line.Unit, line.UnitCostMinor, line.VatTreatment })
            .Select(group => new { group.Key.WbsCode, group.Key.Description, group.Key.Unit, group.Key.UnitCostMinor, group.Key.VatTreatment, Quantity = group.Sum(line => line.Quantity) })
            .ToListAsync(cancellationToken);
        if (planned.Count == 0) return [];

        var bought = await db.Set<CostEntry>().AsNoTracking()
            .Where(entry => entry.ProjectId == projectId && entry.Status == CostEntryStatus.Posted && entry.WbsCode != null && wbsCodes.Contains(entry.WbsCode))
            .GroupBy(entry => new { entry.WbsCode, entry.Description, entry.Unit })
            .Select(group => new ItemQuantity(group.Key.WbsCode!, group.Key.Description, group.Key.Unit, group.Sum(entry => entry.Quantity)))
            .ToListAsync(cancellationToken);
        var ordered = await db.Set<PurchaseOrder>().AsNoTracking()
            .Where(order => order.ProjectId == projectId && order.Status == PurchaseOrderStatus.Approved)
            .SelectMany(order => order.Lines)
            .Where(line => line.WbsCode != null && wbsCodes.Contains(line.WbsCode))
            .Select(line => new
            {
                line.WbsCode, line.Description, line.Unit, line.Quantity,
                Billed = db.Set<CostEntry>().Where(entry => entry.PurchaseOrderLineId == line.Id && entry.Status == CostEntryStatus.Posted)
                    .Sum(entry => (decimal?)entry.Quantity) ?? 0m
            })
            .GroupBy(line => new { line.WbsCode, line.Description, line.Unit })
            .Select(group => new ItemQuantity(group.Key.WbsCode!, group.Key.Description, group.Key.Unit,
                group.Sum(line => line.Quantity > line.Billed ? line.Quantity - line.Billed : 0m)))
            .ToListAsync(cancellationToken);
        var quantities = bought.Concat(ordered).ToArray();

        return planned.GroupBy(line => (Key(line.WbsCode!), Key(line.Description), Key(line.Unit)))
            .Select(group =>
            {
                var first = group.First();
                var prices = group.Select(line => (line.UnitCostMinor, line.VatTreatment)).Distinct().ToArray();
                var item = new PlannedItem(first.WbsCode!, first.Description, first.Unit, group.Sum(line => line.Quantity),
                    prices.Length == 1 ? prices[0].UnitCostMinor : null, prices.Length == 1 ? prices[0].VatTreatment : null, 0m);
                return item with { BoughtQuantity = quantities.Where(other => item.Is(other.WbsCode, other.Description, other.Unit)).Sum(other => other.Quantity) };
            })
            .ToArray();
    }

    private static string Key(string text) => text.Trim().ToUpperInvariant();

    private sealed record ItemQuantity(string WbsCode, string Description, string Unit, decimal Quantity);
}
