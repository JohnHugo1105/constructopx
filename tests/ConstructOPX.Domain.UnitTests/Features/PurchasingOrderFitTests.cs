using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Purchasing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;

namespace ConstructOPX.Domain.UnitTests.Features;

/// <summary>
/// What a draft order would do to the budget it is spent from, and how its prices and quantities compare with the plan. It informs the person who
/// approves; it never decides.
/// </summary>
public sealed class PurchasingOrderFitTests
{
    private static PurchaseOrderLineDto Line(int number, long net, long? gross = null, int? division = 3, string? code = "3200", string description = "Rebar 16 mm",
        decimal quantity = 1m, string unit = "pc", long unitCost = 0, string vat = "Exempt") =>
        new(Guid.NewGuid(), number, division, null, null, code, description, "Material", quantity, unit, unitCost, vat, 1_200, net, (gross ?? net) - net, gross ?? net,
            0, 0, 0, 0, 0, 0m, quantity, 0, 0, false);

    private static PurchaseOrderDto Order(params PurchaseOrderLineDto[] lines) =>
        new(Guid.NewGuid(), "PO-0001", "Draft", Guid.NewGuid(), "Visayas Steel Corp.", Guid.NewGuid(), "Tower", false, null, null, new DateOnly(2026, 2, 1), null, null, null,
            lines.Sum(line => line.NetMinor), lines.Sum(line => line.VatMinor), lines.Sum(line => line.GrossMinor), 0, 0, 0, 0, lines, [], 0, "Cost Engineer",
            TestData.Now, null, null, null, null, null, null, null, null, true, true, true, false, "NotReceived", [], 0, false, 1);

    private static GroupedAmounts Work(int? division, string? code, long net, long? gross = null) => new(division, code, null, null, null, net, gross ?? net);

    private static CostSummaryDto Summary(GroupedAmounts[] budget, GroupedAmounts[] actual, WorkItemAmounts[]? ordered = null,
        VarianceBasis basis = VarianceBasis.IncludingVat)
    {
        static GroupedSums Sums(GroupedAmounts[] work) =>
            new(work, [], [new GroupedAmounts(null, null, null, null, ItemType.Material, work.Sum(item => item.NetMinor), work.Sum(item => item.GrossMinor))]);
        return CostReportBuilder.BuildSummary(new ProjectHeader(Guid.NewGuid(), "Tower", "Active", null), new Dictionary<Guid, string>(), basis, Sums(budget), Sums(actual),
            ordered);
    }

    // ---- The budget ---------------------------------------------------------------------------------------------------------------

    [Theory]
    [InlineData(20_000, 25_000, "OnTrack")]       // 75,000 of 100,000
    [InlineData(35_000, 10_000, "NearLimit")]     // 90,000 of 100,000: the threshold itself
    [InlineData(45_000, 0, "NearLimit")]          // exactly the budget
    [InlineData(45_001, -1, "OverBudget")]        // a centavo over
    public void An_order_is_judged_with_what_is_spent_and_already_ordered_by_the_rule_every_budget_uses(long amount, long left, string health)
    {
        var summary = Summary([Work(3, "3200", 100_000)], [Work(3, "3200", 40_000)], [new WorkItemAmounts(3, "3200", 15_000, 15_000)]);

        var fit = OrderFitService.Build(Order(Line(1, amount)), summary, []);

        Assert.Equal(new OrderBudgetFitDto(3, "Concrete", 100_000, 40_000, 15_000, amount, left, health), Assert.Single(fit.Divisions));
        Assert.Equal(new OrderBudgetFitDto(null, CostReportBuilder.WholeProjectName, 100_000, 40_000, 15_000, amount, left, health), fit.Project);
    }

    [Fact]
    public void Lines_of_one_division_are_added_up_and_the_division_with_the_least_left_comes_first()
    {
        var summary = Summary([Work(3, "3200", 100_000), Work(4, "4200", 50_000)], [Work(4, "4200", 40_000)]);

        var fit = OrderFitService.Build(Order(Line(1, 10_000), Line(2, 20_000, code: "3300"), Line(3, 15_000, division: 4, code: "4200")), summary, []);

        Assert.Equal([(4, 15_000L, -5_000L, "OverBudget"), (3, 30_000L, 70_000L, "OnTrack")],
            fit.Divisions.Select(row => (row.Division!.Value, row.OrderMinor, row.LeftMinor, row.Health)));
        // The project as a whole has room (150,000 planned, 40,000 spent, 45,000 on this order) though one division has not.
        Assert.Equal((45_000L, 65_000L, "OnTrack"), (fit.Project.OrderMinor, fit.Project.LeftMinor, fit.Project.Health));
    }

    [Fact]
    public void An_order_for_work_nobody_planned_says_so()
    {
        var summary = Summary([Work(3, "3200", 100_000)], []);

        var fit = OrderFitService.Build(Order(Line(1, 5_000, division: 9, code: "9700"), Line(2, 1_000, division: null, code: null)), summary, []);

        Assert.Equal(new OrderBudgetFitDto(9, "Finishes", 0, 0, 0, 5_000, -5_000, "Unbudgeted"), fit.Divisions[0]);
        Assert.Equal(new OrderBudgetFitDto(null, CostReportBuilder.UnclassifiedName, 0, 0, 0, 1_000, -1_000, "Unbudgeted"), fit.Divisions[1]);
        Assert.Empty(fit.Items);
    }

    [Fact]
    public void The_order_is_counted_on_the_companys_comparison_basis()
    {
        GroupedAmounts[] budget = [Work(3, "3200", 100_000, 112_000)];
        var order = Order(Line(1, 50_000, 56_000));

        var gross = OrderFitService.Build(order, Summary(budget, []), []);
        var net = OrderFitService.Build(order, Summary(budget, [], basis: VarianceBasis.ExcludingVat), []);

        Assert.Equal(("IncludingVat", 56_000L, 56_000L), (gross.Basis, gross.Project.OrderMinor, gross.Project.LeftMinor));
        Assert.Equal(("ExcludingVat", 50_000L, 50_000L), (net.Basis, net.Project.OrderMinor, net.Project.LeftMinor));
        Assert.Equal((56_000L, 50_000L), (gross.Divisions[0].OrderMinor, net.Divisions[0].OrderMinor));
    }

    // ---- The planned items --------------------------------------------------------------------------------------------------------

    private static readonly CostSummaryDto Empty = Summary([], []);

    private static PlannedItem Rebar(decimal quantity = 1_000m, long? unitCost = 30_000, VatTreatment? vat = VatTreatment.Exempt, decimal bought = 0m) =>
        new("3200", "Rebar 16 mm", "pc", quantity, unitCost, vat, bought);

    [Fact]
    public void A_dearer_price_and_a_quantity_past_the_plan_are_worked_out_for_the_same_item()
    {
        // Planned: 1,000 pieces at 300.00. Bought already: 700. This order: 400 at 345.00, so 45.00 (15%) dearer each and 100 pieces past the plan.
        var fit = OrderFitService.Build(Order(Line(1, 13_800_000, quantity: 400m, unitCost: 34_500)), Empty, [Rebar(bought: 700m)]);

        Assert.Equal(new OrderItemFitDto(1, "Rebar 16 mm", "pc", 34_500, 30_000, 4_500, 1_500, 1_800_000, 1_000m, 700m, 1_100m), Assert.Single(fit.Items));
    }

    [Fact]
    public void A_cheaper_price_is_a_negative_difference_and_the_same_price_is_none()
    {
        var fit = OrderFitService.Build(Order(Line(1, 0, quantity: 10m, unitCost: 27_000), Line(2, 0, quantity: 10m, unitCost: 30_000)), Empty, [Rebar()]);

        Assert.Equal([(-3_000L, -1_000, -30_000L), (0L, 0, 0L)],
            fit.Items.Select(item => (item.UnitDifferenceMinor!.Value, item.DifferenceBps!.Value, item.LineDifferenceMinor!.Value)));
    }

    [Fact]
    public void Two_lines_of_the_same_item_count_together_so_neither_looks_smaller_than_what_is_bought()
    {
        var fit = OrderFitService.Build(Order(Line(1, 0, quantity: 600m, unitCost: 30_000), Line(2, 0, quantity: 500m, unitCost: 30_000)), Empty, [Rebar(bought: 50m)]);

        Assert.Equal([1_150m, 1_150m], fit.Items.Select(item => item.QuantityAfterOrder));
    }

    [Fact]
    public void Prices_are_compared_only_when_the_plan_has_one_price_with_the_same_VAT()
    {
        var line = Line(1, 0, quantity: 10m, unitCost: 34_500, vat: "Inclusive");

        // Several planned prices, or a plan without VAT beside a price that includes it: quantities still compare, prices do not.
        foreach (var plan in new[] { Rebar(unitCost: null, vat: null), Rebar(vat: VatTreatment.Exclusive) })
        {
            var item = Assert.Single(OrderFitService.Build(Order(line), Empty, [plan]).Items);
            Assert.Equal((null, null, null, null), (item.PlannedUnitCostMinor, item.UnitDifferenceMinor, item.DifferenceBps, item.LineDifferenceMinor));
            Assert.Equal((1_000m, 10m), (item.PlannedQuantity, item.QuantityAfterOrder));
        }

        Assert.Equal(4_500, Assert.Single(OrderFitService.Build(Order(line), Empty, [Rebar(vat: VatTreatment.Inclusive)]).Items).UnitDifferenceMinor);
    }

    [Fact]
    public void Only_the_same_code_description_and_unit_is_the_same_item()
    {
        var order = Order(
            Line(1, 0, quantity: 1m, description: " rebar 16 MM ", unit: "PC"),  // the same item, typed differently
            Line(2, 0, quantity: 1m, description: "Rebar 20 mm"),
            Line(3, 0, quantity: 1m, unit: "kg"),
            Line(4, 0, quantity: 1m, code: "3300"),
            Line(5, 0, quantity: 1m, code: null));

        var items = OrderFitService.Build(order, Empty, [Rebar()]).Items;

        Assert.Equal([1], items.Select(item => item.LineNumber));
        Assert.Equal(1m, items[0].QuantityAfterOrder);
    }

    [Fact]
    public void Differences_are_rounded_once_half_away_from_zero_and_a_planned_price_of_nothing_has_no_percent()
    {
        // 1.5 x 0.03 = 0.045 -> 5 centavos (4.5 rounds up). 3 of 7 is 42.857% -> 4,286 bps.
        var rounded = Assert.Single(OrderFitService.Build(Order(Line(1, 0, quantity: 1.5m, unitCost: 10)), Empty, [Rebar(unitCost: 7)]).Items);
        Assert.Equal((3L, 4_286, 5L), (rounded.UnitDifferenceMinor!.Value, rounded.DifferenceBps!.Value, rounded.LineDifferenceMinor!.Value));

        var free = Assert.Single(OrderFitService.Build(Order(Line(1, 0, quantity: 2m, unitCost: 10)), Empty, [Rebar(unitCost: 0)]).Items);
        Assert.Equal((10L, (int?)null, 20L), (free.UnitDifferenceMinor!.Value, free.DifferenceBps, free.LineDifferenceMinor!.Value));
    }

    [Fact]
    public void A_line_planned_at_a_token_price_is_held_to_the_largest_percent_instead_of_failing_the_check()
    {
        // One centavo planned, 500,000.00 quoted: 5 x 10^11 basis points, far more than an int holds.
        var item = Assert.Single(OrderFitService.Build(Order(Line(1, 0, quantity: 1m, unitCost: 50_000_000)), Empty, [Rebar(unitCost: 1)]).Items);

        Assert.Equal((49_999_999L, int.MaxValue), (item.UnitDifferenceMinor!.Value, item.DifferenceBps!.Value));
    }
}
