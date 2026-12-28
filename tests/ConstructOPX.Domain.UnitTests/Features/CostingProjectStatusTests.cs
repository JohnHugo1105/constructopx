using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;

namespace ConstructOPX.Domain.UnitTests.Features;

/// <summary>
/// The health chip a project shows (audit UX-1): the worst of money spent, the forecast with committed orders and the forecast from the work
/// done, worked out once for the dashboard row and the Budget tab, so a project is never "on track" beside a forecast that finishes over budget.
/// </summary>
public sealed class CostingProjectStatusTests
{
    private static readonly ProjectHeader Tower = new(Guid.NewGuid(), "Tower", "Active", null);

    private static ProgressForecastInputs Progress(long earned, long actual) =>
        new(Tower.Id, new MeasuredAmounts(earned, earned), new MeasuredAmounts(actual, actual));

    private static (HealthSignalDto Row, HealthSignalDto Summary) Both(long budget, long actual, long committed, ProgressForecastInputs? progress, string status = "Active")
    {
        var project = Tower with { Status = status };
        var dashboard = CostReportBuilder.BuildDashboard(VarianceBasis.IncludingVat, [project], [new ProjectAmounts(Tower.Id, budget, budget)],
            [new ProjectAmounts(Tower.Id, actual, actual)], committed > 0 ? [new ProjectAmounts(Tower.Id, committed, committed)] : null,
            progress is null ? null : [progress]);
        var summary = CostReportBuilder.BuildSummary(project, new Dictionary<Guid, string>(), VarianceBasis.IncludingVat,
            new GroupedSums([], [], [new GroupedAmounts(null, null, null, null, ItemType.Material, budget, budget)]),
            new GroupedSums([], [], [new GroupedAmounts(null, null, null, null, ItemType.Material, actual, actual)]),
            [new WorkItemAmounts(null, null, committed, committed)], progress);
        return (dashboard.Projects.Single().HealthSignal!, summary.HealthSignal!);
    }

    [Fact]
    public void A_project_spent_within_budget_but_forecast_over_budget_is_over_budget_by_the_forecast_and_not_on_track()
    {
        // 40,000 of 100,000 spent but only 10,000 of work done: forecast 400,000, 300,000 over.
        var (row, summary) = Both(100_000, 40_000, 0, Progress(10_000, 40_000));

        Assert.Equal(new HealthSignalDto("OverBudget", "Forecast", 300_000), row);
        Assert.Equal(row, summary);
    }

    [Theory]
    [InlineData("Completed")]
    [InlineData("Archived")]
    public void A_finished_project_is_judged_by_what_it_cost_and_not_by_progress_nobody_recorded_to_the_end(string status)
    {
        // The same figures as above: 40,000 of 100,000 spent, with only 10,000 of work ever recorded. Nothing is left to spend.
        var (row, summary) = Both(100_000, 40_000, 0, Progress(10_000, 40_000), status);
        Assert.Equal(new HealthSignalDto("OnTrack", "Spent", 0), row);
        Assert.Equal(row, summary);

        // It neither counts as heading over nor turns the company's own verdict; what was recorded is still sent.
        var dashboard = CostReportBuilder.BuildDashboard(VarianceBasis.IncludingVat, [Tower with { Status = status }], [new ProjectAmounts(Tower.Id, 100_000, 100_000)],
            [new ProjectAmounts(Tower.Id, 40_000, 40_000)], null, [Progress(10_000, 40_000)]);
        Assert.Equal(new DashboardHealthCountsDto(0, 0, 0, 1), dashboard.Totals.HealthCounts);
        Assert.Equal("OnTrack", dashboard.Totals.HealthSignal!.Health);
        Assert.Equal(300_000, dashboard.Projects.Single().ProgressForecast!.OverBudgetMinor);

        // An order still open for it does count, and so does money already spent over the budget.
        Assert.Equal(new HealthSignalDto("OverBudget", "Committed", 10_000), Both(100_000, 60_000, 50_000, null, status).Row);
        Assert.Equal(new HealthSignalDto("OverBudget", "Spent", 20_000), Both(100_000, 120_000, 0, Progress(10_000, 120_000), status).Row);
    }

    [Fact]
    public void Committed_orders_that_take_the_forecast_over_budget_show_the_amount_over()
    {
        var (row, summary) = Both(100_000, 60_000, 50_000, null);

        Assert.Equal(new HealthSignalDto("OverBudget", "Committed", 10_000), row);
        Assert.Equal(row, summary);
    }

    [Fact]
    public void Money_already_spent_over_the_budget_wins_over_a_forecast_that_is_just_as_bad()
    {
        var (row, _) = Both(100_000, 120_000, 0, Progress(10_000, 120_000));

        Assert.Equal(new HealthSignalDto("OverBudget", "Spent", 20_000), row);
    }

    [Fact]
    public void A_project_with_no_worrying_signal_stays_on_track_and_says_it_is_about_money_spent()
    {
        var (row, summary) = Both(100_000, 40_000, 0, Progress(50_000, 40_000));

        Assert.Equal(new HealthSignalDto("OnTrack", "Spent", 0), row);
        Assert.Equal(row, summary);
    }

    [Fact]
    public void A_forecast_close_to_the_budget_reads_near_the_limit()
    {
        // 50,000 of work for 47,500 spent: forecast 95,000 of 100,000.
        var (row, _) = Both(100_000, 47_500, 0, Progress(50_000, 47_500));

        Assert.Equal(new HealthSignalDto("NearLimit", "Forecast", 0), row);
    }

    [Fact]
    public void The_company_row_is_over_budget_when_any_project_is_forecast_over_it()
    {
        var dashboard = CostReportBuilder.BuildDashboard(VarianceBasis.IncludingVat, [Tower], [new ProjectAmounts(Tower.Id, 100_000, 100_000)],
            [new ProjectAmounts(Tower.Id, 40_000, 40_000)], null, [Progress(10_000, 40_000)]);

        Assert.Equal(new HealthSignalDto("OverBudget", "Forecast", 300_000), dashboard.Totals.HealthSignal);
    }
}
