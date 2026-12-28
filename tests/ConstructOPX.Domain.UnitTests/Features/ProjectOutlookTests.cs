using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Progress;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Projects;

namespace ConstructOPX.Domain.UnitTests.Features;

/// <summary>
/// The outlook a home page and a project page lead with: the cost summary and the progress report side by side, so it can only repeat what those
/// two show. Here every amount is without VAT unless a test says otherwise, so net equals gross.
/// </summary>
public sealed class ProjectOutlookTests
{
    private static readonly DateOnly AsOf = new(2026, 1, 31);

    private static readonly Project Tower = Project.Create(Guid.NewGuid(), TestData.Tenant, "Tower A", "ACME Realty", null, 1_000_000, new DateOnly(2026, 1, 1),
        new DateOnly(2026, 4, 11), TestData.Now);

    private static ProgressLineRow Line(int? division, string? code, long budget, int? percentBps) =>
        new(Guid.NewGuid(), $"Line {code}", division, code, budget, budget, percentBps, percentBps is null ? null : new DateOnly(2026, 1, 20));

    private static GroupedSums Sums(IEnumerable<GroupedAmounts> work)
    {
        var rows = work.ToArray();
        return new GroupedSums(rows, [], [new GroupedAmounts(null, null, null, null, ItemType.Material, rows.Sum(row => row.NetMinor), rows.Sum(row => row.GrossMinor))]);
    }

    /// <summary>Both reports of one project, built from the same lines and costs the way the two services build them.</summary>
    private static (CostSummaryDto Cost, ProgressDto Work) Reports(ProgressLineRow[] lines, (int? Division, string? Code, long Amount)[] spent,
        WorkItemAmounts[]? ordered = null, Project? project = null)
    {
        project ??= Tower;
        var total = spent.Sum(cost => cost.Amount);
        var actual = new MeasuredAmounts(total, total);
        var work = ProgressReportBuilder.Build(project, VarianceBasis.IncludingVat, AsOf, lines, actual, includeLines: false);
        var earned = work.EarnedValue.EarnedMinor;
        var cost = CostReportBuilder.BuildSummary(new ProjectHeader(project.Id, project.Name, "Active", project.ContractPriceMinor), new Dictionary<Guid, string>(),
            VarianceBasis.IncludingVat,
            Sums(lines.Select(line => new GroupedAmounts(line.Division, line.WbsCode, null, null, null, line.NetMinor, line.GrossMinor))),
            Sums(spent.Select(row => new GroupedAmounts(row.Division, row.Code, null, null, null, row.Amount, row.Amount))), ordered,
            earned > 0 ? new ProgressForecastInputs(project.Id, new MeasuredAmounts(earned, earned), actual) : null);
        return (cost, work);
    }

    [Fact]
    public void The_division_whose_spending_is_furthest_ahead_of_its_work_comes_first()
    {
        // Concrete: 60,000 spent for 50,000 of work (10,000 ahead). Finishes: 45,000 spent for 5,000 (40,000 ahead). Masonry: 10,000 for 40,000.
        var (cost, work) = Reports(
            [Line(3, "3300", 100_000, 5_000), Line(4, "4200", 50_000, 8_000), Line(9, "9700", 50_000, 1_000), Line(9, "9700", 10_000, null)],
            [(3, "3300", 60_000), (4, "4200", 10_000), (9, "9700", 45_000)]);

        var outlook = ProjectOutlookService.Build(cost, work);

        Assert.Equal([9, 3, 4], outlook.Divisions.Select(row => row.Division));
        Assert.Equal([40_000L, 10_000L, -30_000L], outlook.Divisions.Select(row => row.AheadMinor!.Value));
        var finishes = outlook.Divisions[0];
        Assert.Equal(("Finishes", 60_000L, 45_000L, 5_000L), (finishes.Name, finishes.BudgetMinor, finishes.ActualMinor, finishes.EarnedMinor!.Value));
        // One of its two lines was never updated: that may be why it looks bad, so the page has to know.
        Assert.Equal((2, 1), (finishes.LineCount, finishes.NotUpdatedCount));
    }

    [Fact]
    public void It_repeats_the_figures_of_the_cost_summary_and_the_progress_report()
    {
        // 200,000 planned, 50,000 of work done for 80,000: the project is heading for 200,000 x 80,000 / 50,000 = 320,000.
        var (cost, work) = Reports([Line(3, "3300", 200_000, 2_500)], [(3, "3300", 80_000)], [new WorkItemAmounts(3, "3300", 20_000, 20_000)]);

        var outlook = ProjectOutlookService.Build(cost, work);

        Assert.Equal((Tower.Id, "Tower A", "Active", "IncludingVat"), (outlook.ProjectId, outlook.ProjectName, outlook.ProjectStatus, outlook.Basis));
        Assert.Equal(cost.Position, outlook.Position);
        Assert.Equal(cost.Commitments, outlook.Commitments);
        Assert.Equal(cost.HealthSignal, outlook.HealthSignal);
        Assert.Equal(new ProgressForecastDto(320_000, 120_000, 2_500), outlook.Forecast);
        Assert.Equal((1_000_000L, 920_000L, 800_000L), (outlook.ContractPriceMinor!.Value, outlook.MarginAfterActualMinor!.Value, outlook.BudgetMarginMinor!.Value));
        Assert.Equal(work.EarnedValue.ForecastMarginMinor, outlook.ForecastMarginMinor);
        Assert.Equal(680_000, outlook.ForecastMarginMinor);
        Assert.Equal((50_000L, 2_500, 3_000), (outlook.EarnedMinor!.Value, outlook.PercentCompleteBps!.Value, outlook.PlannedPercentBps!.Value));
        Assert.Equal(new DateOnly(2026, 1, 20), outlook.ProgressUpdatedOn);
    }

    [Fact]
    public void Before_any_work_is_recorded_there_is_no_forecast_and_no_forecast_margin()
    {
        var (cost, work) = Reports([Line(3, "3300", 200_000, null)], [(3, "3300", 80_000)]);

        var outlook = ProjectOutlookService.Build(cost, work);

        Assert.Null(outlook.Forecast);
        // The progress report's own margin is the budget's again at this point; showing it as a forecast would be a guess.
        Assert.NotNull(work.EarnedValue.ForecastMarginMinor);
        Assert.Null(outlook.ForecastMarginMinor);
        Assert.Null(outlook.ProgressUpdatedOn);
        Assert.Equal((0L, 80_000L, 1, 1), (outlook.Divisions[0].EarnedMinor!.Value, outlook.Divisions[0].AheadMinor!.Value, outlook.Divisions[0].LineCount,
            outlook.Divisions[0].NotUpdatedCount));
    }

    [Fact]
    public void A_company_without_progress_gets_its_money_figures_and_no_word_about_the_work()
    {
        var (cost, _) = Reports([Line(3, "3300", 200_000, null), Line(4, "4200", 10_000, null)], [(4, "4200", 80_000)]);

        var outlook = ProjectOutlookService.Build(cost, work: null);

        Assert.Equal([3, 4], outlook.Divisions.Select(row => row.Division));
        Assert.All(outlook.Divisions, row => Assert.Equal((null, null, null, 0), (row.EarnedMinor, row.AheadMinor, row.PercentBps, row.NotUpdatedCount)));
        Assert.Null(outlook.EarnedMinor);
        Assert.Null(outlook.PercentCompleteBps);
        Assert.Null(outlook.PlannedPercentBps);
        Assert.Null(outlook.ForecastMarginMinor);
        Assert.Equal(cost.Position, outlook.Position);
    }

    [Fact]
    public void A_division_that_is_only_ordered_is_left_out_and_one_with_costs_but_no_budget_stays()
    {
        var (cost, work) = Reports([Line(3, "3300", 200_000, 5_000)], [(3, "3300", 90_000), (null, null, 30_000)], [new WorkItemAmounts(9, "9700", 5_000, 5_000)]);

        var outlook = ProjectOutlookService.Build(cost, work);

        // Finishes has nothing spent and nothing planned, so there is no work to compare. What is in no division has: 30,000 spent, no work recorded.
        Assert.Contains(cost.ByDivision, row => row.Division == 9);
        Assert.Equal([null, 3], outlook.Divisions.Select(row => row.Division));
        Assert.Equal((0L, 30_000L, 0L, 30_000L), (outlook.Divisions[0].BudgetMinor, outlook.Divisions[0].ActualMinor, outlook.Divisions[0].EarnedMinor!.Value,
            outlook.Divisions[0].AheadMinor!.Value));
    }

    [Fact]
    public void Without_a_contract_price_there_is_a_forecast_and_no_margin()
    {
        var project = Project.Create(Guid.NewGuid(), TestData.Tenant, "Tower B", null, null, null, new DateOnly(2026, 1, 1), null, TestData.Now);
        var (cost, work) = Reports([Line(3, "3300", 200_000, 2_500)], [(3, "3300", 80_000)], project: project);

        var outlook = ProjectOutlookService.Build(cost, work);

        Assert.Equal(320_000, outlook.Forecast!.EstimateAtCompletionMinor);
        Assert.Null(outlook.ForecastMarginMinor);
        Assert.Null(outlook.MarginAfterActualMinor);
        Assert.Null(outlook.PlannedPercentBps);
    }
}
