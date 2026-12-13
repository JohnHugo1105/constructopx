using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Schedule;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Progress;
using ConstructOPX.Domain.Features.Projects;
using ConstructOPX.Domain.Features.Schedule;

namespace ConstructOPX.Application.Features.Progress;

/// <summary>
/// Turns the rows the reader returned into the progress report: each line's earned value, the roll-ups by division, and the project's earned
/// value on the company's comparison basis. Nothing here reads the database, so every figure comes from one calculation however it is
/// shown.
/// <para>
/// The planned value follows the project's schedule when it has one: when at least one activity has budget lines linked (weight above zero),
/// the planned value is the schedule's (each activity's weight times the share of its planned days gone, see <see cref="SchedulePlan"/>, plus the
/// budget lines in no activity on the straight line over the project's dates, so planned and earned value cover the same lines), and the
/// schedule index and variance are worked out from it. Otherwise (no weight, or no target end date while a line is in no activity) it stays the
/// straight line over the project's start and target end dates, which is none without an end date.
/// Forecasts use the cost index and never the planned value, so a schedule changes none of them.
/// </para>
/// </summary>
public static class ProgressReportBuilder
{
    public const string PlannedFromSchedule = "Schedule";
    public const string PlannedFromProjectDates = "ProjectDates";

    /// <param name="schedule">The project's active schedule activities; null or empty keeps the straight-line planned value.</param>
    /// <param name="includeLines">False to return each division's totals and line count with an empty lines array. Lines can then be
    /// read a page at a time, so the report stays small however many lines the project has.</param>
    public static ProgressDto Build(Project project, VarianceBasis basis, DateOnly asOf, IReadOnlyList<ProgressLineRow> rows, MeasuredAmounts actual,
        IReadOnlyList<ScheduleActivityRow>? schedule = null, bool includeLines = true)
    {
        var lines = rows.Select(row => ToLine(row, basis)).ToArray();

        var divisions = rows.Zip(lines)
            .GroupBy(pair => pair.First.Division)
            .OrderBy(group => group.Key is null).ThenBy(group => group.Key)
            .Select(group => ToDivision(group.Key, group.Select(pair => pair.Second).ToArray(), includeLines))
            .ToArray();

        var weights = schedule is { Count: > 0 } ? ScheduleWeights.From(schedule, rows, basis, project) : null;
        return Report(project, basis, asOf, divisions, actual, rows.Max(row => row.LastUpdatedOn), weights,
            basis == VarianceBasis.IncludingVat ? default : (rows.Sum(row => row.GrossMinor),
                rows.Sum(row => EarnedValueCalculator.LineEarnedValue(row.GrossMinor, row.PercentBps ?? 0))));
    }

    /// <summary>Division totals suffice when no schedule activity has linked lines.</summary>
    public static ProgressDto FromDivisions(Project project, VarianceBasis basis, DateOnly asOf,
        IReadOnlyList<ProgressDivisionAmounts> totals, MeasuredAmounts actual) =>
        Report(project, basis, asOf, totals.Select(row => Division(row.Division, row.Budget.On(basis), row.Earned.On(basis),
            [], row.LineCount)).ToArray(), actual, totals.Max(row => row.LastUpdatedOn), null,
            (totals.Sum(row => row.Budget.GrossMinor), totals.Sum(row => row.Earned.GrossMinor)));

    private static ProgressDto Report(Project project, VarianceBasis basis, DateOnly asOf, ProgressDivisionDto[] divisions,
        MeasuredAmounts actual, DateOnly? lastUpdated, ScheduleWeights? weights, (long Budget, long Earned) gross)
    {
        var planned = PlannedProgress.From(project.StartDate, project.TargetEndDate, asOf);
        var budgetTotal = divisions.Sum(division => division.BudgetMinor);
        var earnedTotal = divisions.Sum(division => division.EarnedMinor);
        var figures = EarnedValueCalculator.Calculate(budgetTotal, earnedTotal, actual.On(basis), planned);
        var plannedFrom = planned is null ? null : PlannedFromProjectDates;
        if (weights is { UsesSchedule: true })
        {
            figures = WithSchedule(figures, weights.PlannedAt(asOf));
            plannedFrom = PlannedFromSchedule;
        }

        // The contract price includes VAT, so the margin is worked out on amounts with VAT whatever basis the screen compares on.
        var grossFigures = basis == VarianceBasis.IncludingVat
            ? figures
            : EarnedValueCalculator.Calculate(gross.Budget, gross.Earned, actual.GrossMinor, planned);
        var margin = EarnedValueCalculator.ForecastMarginMinor(project.ContractPriceMinor, grossFigures.EstimateAtCompletionMinor);

        return new ProgressDto(project.Id, asOf, basis.ToString(), lastUpdated is not null, lastUpdated,
            new EarnedValueDto(figures.BudgetAtCompletionMinor, figures.EarnedMinor, figures.ActualMinor, figures.PlannedMinor, figures.CostVarianceMinor,
                figures.ScheduleVarianceMinor, figures.CostIndexBps, figures.ScheduleIndexBps, figures.EstimateAtCompletionMinor,
                figures.EstimateToCompleteMinor, figures.VarianceAtCompletionMinor, figures.PercentCompleteBps, figures.PlannedPercentBps,
                project.ContractPriceMinor, margin),
            divisions, plannedFrom);
    }

    /// <summary>
    /// The figures with the schedule's planned value in place of the straight line: the schedule variance is earned minus planned, the schedule
    /// index earned over planned (none while nothing is planned yet) and the planned percent the planned value as a share of the budget. Every
    /// other figure (the forecasts included) does not use the planned value and stays as calculated.
    /// </summary>
    private static EarnedValueFigures WithSchedule(EarnedValueFigures figures, long plannedMinor) => figures with
    {
        PlannedMinor = plannedMinor,
        ScheduleVarianceMinor = figures.EarnedMinor - plannedMinor,
        ScheduleIndexBps = plannedMinor > 0 ? Share(figures.EarnedMinor, plannedMinor) : null,
        PlannedPercentBps = figures.BudgetAtCompletionMinor > 0 ? Share(plannedMinor, figures.BudgetAtCompletionMinor) : null
    };

    /// <summary>One line's figures: the single calculation behind the totals and behind every page of lines.</summary>
    public static ProgressLineDto ToLine(ProgressLineRow row, VarianceBasis basis)
    {
        var budget = BudgetOn(row, basis);
        var percent = row.PercentBps ?? 0;
        return new ProgressLineDto(row.BudgetLineId, row.Description, row.WbsCode, budget, percent, row.LastUpdatedOn,
            EarnedValueCalculator.LineEarnedValue(budget, percent));
    }

    private static ProgressDivisionDto ToDivision(int? division, IReadOnlyList<ProgressLineDto> lines, bool includeLines) =>
        Division(division, lines.Sum(line => line.BudgetMinor), lines.Sum(line => line.EarnedMinor), includeLines ? lines : [], lines.Count);

    private static ProgressDivisionDto Division(int? division, long budget, long earned, IReadOnlyList<ProgressLineDto> lines, int count)
    {
        var name = division is null ? CostReportBuilder.UnclassifiedName : WbsCatalog.MainScopeOf(division.Value) ?? $"Division {division}";
        return new ProgressDivisionDto(division, name, budget, earned, budget == 0 ? null : Share(earned, budget), lines, count);
    }

    private static long BudgetOn(ProgressLineRow row, VarianceBasis basis) => basis == VarianceBasis.ExcludingVat ? row.NetMinor : row.GrossMinor;

    private static int Share(long earned, long budget) =>
        (int)Math.Min(decimal.Round(earned * 10_000m / budget, 0, MidpointRounding.AwayFromZero), int.MaxValue);
}
