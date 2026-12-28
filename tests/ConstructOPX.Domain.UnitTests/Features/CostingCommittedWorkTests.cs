using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;

namespace ConstructOPX.Domain.UnitTests.Features;

/// <summary>
/// What is ordered, split by division and work item: each part says how much of its budget is still free, the parts add up to the project's
/// figure, and work that is only ordered is shown instead of being left out.
/// </summary>
public sealed class CostingCommittedWorkTests
{
    private static readonly ProjectHeader Tower = new(Guid.NewGuid(), "Tower", "Active", null);

    private static GroupedAmounts Work(int? division, string? code, long net, long? gross = null) =>
        new(division, code, null, null, null, net, gross ?? net);

    /// <summary>The same amounts as one item type, which is what the project's own position is added up from.</summary>
    private static GroupedSums Sums(params GroupedAmounts[] work) =>
        new(work, [], [new GroupedAmounts(null, null, null, null, ItemType.Material, work.Sum(item => item.NetMinor), work.Sum(item => item.GrossMinor))]);

    private static CostSummaryDto Summary(GroupedSums budget, GroupedSums actual, VarianceBasis basis, params WorkItemAmounts[] ordered) =>
        CostReportBuilder.BuildSummary(Tower, new Dictionary<Guid, string>(), basis, budget, actual, ordered);

    [Fact]
    public void Each_division_and_work_item_says_what_is_ordered_and_what_is_left_once_it_is_paid()
    {
        // Rebar: 100,000 planned, 40,000 spent, 55,000 ordered: 5,000 left, near its limit. Concrete: 200,000 planned, nothing else.
        var summary = Summary(Sums(Work(3, "3200", 100_000), Work(3, "3300", 200_000)), Sums(Work(3, "3200", 40_000)), VarianceBasis.IncludingVat,
            new WorkItemAmounts(3, "3200", 30_000, 30_000), new WorkItemAmounts(3, "3200", 25_000, 25_000));

        var concrete = Assert.Single(summary.ByDivision);
        Assert.Equal((55_000L, 205_000L, "OnTrack"), (concrete.CommittedMinor, concrete.ForecastRemainingMinor, concrete.ForecastHealth));
        var rebar = concrete.Wbs.Single(item => item.WbsCode == "3200");
        Assert.Equal((55_000L, 5_000L, "NearLimit"), (rebar.CommittedMinor, rebar.ForecastRemainingMinor, rebar.ForecastHealth));
        // What is spent is judged on its own, as before: the order changes only the figures that count it.
        Assert.Equal((60_000L, 4_000, "OnTrack"), (rebar.RemainingMinor, rebar.UsedBps!.Value, rebar.Health));
        var pour = concrete.Wbs.Single(item => item.WbsCode == "3300");
        Assert.Equal((0L, 200_000L, "OnTrack"), (pour.CommittedMinor, pour.ForecastRemainingMinor, pour.ForecastHealth));
    }

    [Fact]
    public void Work_that_is_only_ordered_gets_its_own_row_so_the_parts_add_up_to_the_project()
    {
        var summary = Summary(Sums(Work(3, "3300", 100_000)), Sums(Work(3, "3300", 10_000)), VarianceBasis.IncludingVat,
            new WorkItemAmounts(3, "3300", 20_000, 20_000),
            new WorkItemAmounts(3, "3200", 7_000, 7_000),    // no budget and no cost under this code
            new WorkItemAmounts(9, "9700", 5_000, 5_000),    // nor anything at all in this division
            new WorkItemAmounts(null, null, 3_000, 3_000));  // an order in no division

        Assert.Equal(35_000, summary.Commitments!.CommittedMinor);
        Assert.Equal(summary.Commitments.CommittedMinor, summary.ByDivision.Sum(row => row.CommittedMinor));
        Assert.All(summary.ByDivision.Where(row => row.Division is not null), row => Assert.Equal(row.CommittedMinor, row.Wbs.Sum(item => item.CommittedMinor)));

        var rebar = summary.ByDivision.Single(row => row.Division == 3).Wbs.Single(item => item.WbsCode == "3200");
        Assert.Equal(("Concrete Reinforcement", 0L, 0L, 7_000L, "NoActivity", "Unbudgeted"),
            (rebar.Name, rebar.BudgetMinor, rebar.ActualMinor, rebar.CommittedMinor, rebar.Health, rebar.ForecastHealth));
        var finishes = summary.ByDivision.Single(row => row.Division == 9);
        Assert.Equal(("Finishes", 5_000L, -5_000L), (finishes.Name, finishes.CommittedMinor, finishes.ForecastRemainingMinor));
        var loose = summary.ByDivision[^1];
        Assert.Equal(((int?)null, CostReportBuilder.UnclassifiedName, 3_000L), (loose.Division, loose.Name, loose.CommittedMinor));
        Assert.Empty(loose.Wbs);
    }

    [Fact]
    public void Ordered_work_follows_the_comparison_basis_like_the_budget_and_the_cost()
    {
        var budget = Sums(Work(3, "3300", 100_000, 112_000));
        var actual = Sums(Work(3, "3300", 20_000, 22_400));
        var ordered = new WorkItemAmounts(3, "3300", 50_000, 56_000);

        var gross = Summary(budget, actual, VarianceBasis.IncludingVat, ordered).ByDivision.Single();
        var net = Summary(budget, actual, VarianceBasis.ExcludingVat, ordered).ByDivision.Single();

        Assert.Equal((56_000L, 33_600L), (gross.CommittedMinor, gross.ForecastRemainingMinor));
        Assert.Equal((50_000L, 30_000L), (net.CommittedMinor, net.ForecastRemainingMinor));
    }

    [Fact]
    public void The_work_with_the_least_left_after_its_orders_comes_first()
    {
        // On spending alone concrete (5,000 left) is tighter than masonry (80,000 left); masonry's orders put it 10,000 over.
        var summary = Summary(Sums(Work(3, "3300", 100_000), Work(4, "4200", 100_000)), Sums(Work(3, "3300", 95_000), Work(4, "4200", 20_000)),
            VarianceBasis.IncludingVat, new WorkItemAmounts(4, "4200", 90_000, 90_000));

        Assert.Equal([4, 3], summary.ByDivision.Select(row => row.Division));
        Assert.Equal(["OverBudget", "NearLimit"], summary.ByDivision.Select(row => row.ForecastHealth));
        Assert.Equal(["OnTrack", "NearLimit"], summary.ByDivision.Select(row => row.Health));
    }

    [Fact]
    public void Without_orders_the_free_amount_is_simply_what_is_left()
    {
        var division = Summary(Sums(Work(3, "3300", 100_000)), Sums(Work(3, "3300", 40_000)), VarianceBasis.IncludingVat).ByDivision.Single();

        Assert.Equal((0L, division.RemainingMinor, division.Health), (division.CommittedMinor, division.ForecastRemainingMinor, division.ForecastHealth));
    }
}
