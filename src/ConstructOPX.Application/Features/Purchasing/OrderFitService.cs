using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Purchasing;

namespace ConstructOPX.Application.Features.Purchasing;

/// <summary>
/// Whether a draft order fits the budget it would be spent from: the question the person who approves it has to answer. It takes the
/// project's cost summary, which leaves drafts out, and adds the order to it. Nothing is saved, and an order that does not fit can still be
/// approved: the figures inform the decision, they do not make it.
/// </summary>
public sealed class OrderFitService(PurchaseOrderService orders, CostReportService costs, IPlannedItemReader planned)
{
    public async Task<OrderFitDto> GetAsync(Guid orderId, CancellationToken cancellationToken)
    {
        var order = await orders.GetAsync(orderId, cancellationToken);
        if (order.Status != nameof(PurchaseOrderStatus.Draft))
            throw new DomainRuleException(order.Status == nameof(PurchaseOrderStatus.Cancelled)
                ? "This order was cancelled, so there is nothing to check against the budget."
                : "This order is already counted in the project's budget.");
        var summary = await costs.ProjectSummaryAsync(order.ProjectId, cancellationToken);
        var codes = order.Lines.Select(line => line.WbsCode).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        return Build(order, summary, codes.Length == 0 ? [] : await planned.ListAsync(order.ProjectId, codes, cancellationToken));
    }

    public static OrderFitDto Build(PurchaseOrderDto order, CostSummaryDto summary, IReadOnlyList<PlannedItem> planned)
    {
        var net = summary.Basis == nameof(VarianceBasis.ExcludingVat);
        var rows = summary.ByDivision.ToDictionary(row => row.Division ?? 0);
        var divisions = order.Lines
            .GroupBy(line => line.Division ?? 0)
            .Select(group =>
            {
                var number = group.Key == 0 ? (int?)null : group.Key;
                var row = rows.GetValueOrDefault(group.Key);
                return Fit(number, CostReportBuilder.DivisionName(number), row?.BudgetMinor ?? 0, row?.ActualMinor ?? 0, row?.CommittedMinor ?? 0,
                    group.Sum(line => net ? line.NetMinor : line.GrossMinor));
            })
            .OrderBy(row => row.LeftMinor).ThenBy(row => row.Division ?? int.MaxValue)
            .ToArray();
        return new OrderFitDto(summary.Basis,
            Fit(null, CostReportBuilder.WholeProjectName, summary.Position.BudgetMinor, summary.Position.ActualMinor, summary.Commitments?.CommittedMinor ?? 0,
                net ? order.NetMinor : order.GrossMinor),
            divisions, ItemsOf(order, planned));
    }

    /// <summary>The order's lines beside the plan. Two lines for the same item count together, so neither looks smaller than what is being bought.</summary>
    private static OrderItemFitDto[] ItemsOf(PurchaseOrderDto order, IReadOnlyList<PlannedItem> planned) =>
        order.Lines.OrderBy(line => line.LineNumber).SelectMany(line =>
        {
            if (planned.FirstOrDefault(item => item.Is(line.WbsCode, line.Description, line.Unit)) is not { } item) return Array.Empty<OrderItemFitDto>();
            var after = item.BoughtQuantity + order.Lines.Where(other => item.Is(other.WbsCode, other.Description, other.Unit)).Sum(other => other.Quantity);
            var price = item.UnitCostMinor is { } cost && item.VatTreatment?.ToString() == line.VatTreatment ? cost : (long?)null;
            var difference = line.UnitCostMinor - price;
            return
            [
                new OrderItemFitDto(line.LineNumber, line.Description, line.Unit, line.UnitCostMinor, price, difference,
                    price > 0 ? ShareOf(difference!.Value, price.Value) : null,
                    difference is { } each ? (long)decimal.Round(each * line.Quantity, MidpointRounding.AwayFromZero) : null,
                    item.Quantity, item.BoughtQuantity, after)
            ];
        }).ToArray();

    /// <summary>The difference in basis points of the planned price, held to the largest <c>int</c>: a line planned at a token price can be thousands of times dearer.</summary>
    private static int ShareOf(long difference, long price) =>
        (int)Math.Min(decimal.Round(difference * 10_000m / price, MidpointRounding.AwayFromZero), int.MaxValue);

    private static OrderBudgetFitDto Fit(int? division, string name, long budget, long actual, long committed, long order)
    {
        var after = new BudgetPosition(budget, checked(actual + committed + order));
        return new OrderBudgetFitDto(division, name, budget, actual, committed, order, after.RemainingMinor, after.Health.ToString());
    }
}
