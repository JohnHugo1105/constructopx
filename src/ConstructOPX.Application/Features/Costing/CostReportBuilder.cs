using ConstructOPX.Application.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Progress;

namespace ConstructOPX.Application.Features.Costing;

/// <summary>
/// Turns the grouped sums into the dashboard and the project cost summary. Pure functions: every figure is derived here, once, from
/// <see cref="BudgetPosition"/> and the company's comparison basis, so the dashboard and a project page can never disagree.
/// </summary>
public static class CostReportBuilder
{
    public const string UnclassifiedName = "Not yet assigned to a division";
    public const string WholeProjectName = "Whole project";

    // ---- Dashboard ----------------------------------------------------------------------------------------------------------

    /// <summary>
    /// The dashboard. The totals (and the counts of projects that need attention) add up every project; the rows are sorted worst first and
    /// only the requested page of them is returned, so the response stays small however many projects the company has. With no
    /// <paramref name="page"/> every row is returned.
    /// </summary>
    public static DashboardDto BuildDashboard(VarianceBasis basis, IReadOnlyList<ProjectHeader> projects, IReadOnlyList<ProjectAmounts> budgets,
        IReadOnlyList<ProjectAmounts> actuals, IReadOnlyList<ProjectAmounts>? commitments = null,
        IReadOnlyList<ProgressForecastInputs>? progress = null, PageRequest? page = null)
    {
        var progressByProject = (progress ?? []).ToDictionary(item => item.ProjectId);
        var commitmentByProject = (commitments ?? []).GroupBy(item => item.ProjectId)
            .ToDictionary(group => group.Key, group => new MeasuredAmounts(group.Sum(item => item.NetMinor), group.Sum(item => item.GrossMinor)));
        var budgetByProject = budgets.ToDictionary(item => item.ProjectId, item => new MeasuredAmounts(item.NetMinor, item.GrossMinor));
        var actualByProject = actuals.ToDictionary(item => item.ProjectId, item => new MeasuredAmounts(item.NetMinor, item.GrossMinor));

        var rows = new List<DashboardProjectRowDto>(projects.Count);
        long totalBudget = 0, totalActual = 0, totalCommitted = 0;
        var forecastOver = 0;
        long forecastOverMinor = 0;
        int overBudgetCount = 0, forecastOnlyOverBudgetCount = 0, unbudgetedCount = 0, nearLimitCount = 0, onTrackCount = 0;
        long? totalPrice = null, totalMargin = null, totalBudgetMargin = null;

        foreach (var project in projects)
        {
            var budget = budgetByProject.GetValueOrDefault(project.Id);
            var actual = actualByProject.GetValueOrDefault(project.Id);
            var position = new BudgetPosition(budget.On(basis), actual.On(basis));
            var margin = Margin(project.ContractPriceMinor, actual.GrossMinor);
            var budgetMargin = Margin(project.ContractPriceMinor, budget.GrossMinor);

            var committed = commitmentByProject.GetValueOrDefault(project.Id).On(basis);
            var progressForecast = ProgressForecast(position.BudgetMinor, progressByProject.GetValueOrDefault(project.Id), basis);
            if (progressForecast is { OverBudgetMinor: > 0 }) forecastOver++;
            var commitmentPosition = Forecast(position, committed);
            var status = Status(position, commitmentPosition, progressForecast);
            switch (status.Health)
            {
                case nameof(BudgetHealth.OverBudget) when position.Health == BudgetHealth.OverBudget: overBudgetCount++; break;
                case nameof(BudgetHealth.OverBudget): forecastOnlyOverBudgetCount++; break;
                case nameof(BudgetHealth.Unbudgeted): unbudgetedCount++; break;
                case nameof(BudgetHealth.NearLimit): nearLimitCount++; break;
                case nameof(BudgetHealth.OnTrack): onTrackCount++; break;
            }
            if (progressForecast is { OverBudgetMinor: > 0 }) forecastOverMinor = checked(forecastOverMinor + progressForecast.OverBudgetMinor);
            rows.Add(new DashboardProjectRowDto(project.Id, project.Name, project.Status, project.ContractPriceMinor, position.BudgetMinor,
                position.ActualMinor, position.RemainingMinor, position.UsedBps, position.Health.ToString(), margin, budgetMargin,
                commitmentPosition, progressForecast, status));

            totalBudget = checked(totalBudget + position.BudgetMinor);
            totalActual = checked(totalActual + position.ActualMinor);
            totalCommitted = checked(totalCommitted + committed);
            totalPrice = AddOptional(totalPrice, project.ContractPriceMinor);
            totalMargin = AddOptional(totalMargin, margin);
            totalBudgetMargin = AddOptional(totalBudgetMargin, budgetMargin);
        }

        var overall = new BudgetPosition(totalBudget, totalActual);
        var totals = new DashboardTotalsDto(rows.Count, totalPrice, overall.BudgetMinor, overall.ActualMinor, overall.RemainingMinor,
            overall.UsedBps, overall.Health.ToString(), totalMargin, totalBudgetMargin, Forecast(overall, totalCommitted), forecastOver,
            new DashboardHealthCountsDto(overBudgetCount, unbudgetedCount, nearLimitCount, onTrackCount, forecastOnlyOverBudgetCount),
            TotalsStatus(overall, Forecast(overall, totalCommitted), forecastOverMinor));

        var ordered = rows.OrderBy(DashboardGroup)
            .ThenByDescending(DashboardForecastOverrun)
            .ThenBy(row => row.Name, StringComparer.InvariantCultureIgnoreCase)
            .ThenBy(row => row.Id)
            .ToArray();
        return page is { } request
            ? new DashboardDto(basis.ToString(), ordered.Skip(request.Skip).Take(request.SafePageSize).ToArray(), totals, request.SafePage, request.SafePageSize)
            : new DashboardDto(basis.ToString(), ordered, totals, 1, Math.Max(1, ordered.Length));
    }

    /// <summary>
    /// What needs a look comes first: over budget, then the projects forecast to finish over budget, then unbudgeted, near the limit, on track
    /// and no activity.
    /// </summary>
    private static int DashboardGroup(DashboardProjectRowDto row) => row.Health == nameof(BudgetHealth.OverBudget)
        ? 0
        : 5 - Severity(row.HealthSignal!.Health);

    /// <summary>Within the forecast-over group the biggest overrun comes first; every other group is by name and id.</summary>
    private static long DashboardForecastOverrun(DashboardProjectRowDto row) =>
        row.HealthSignal is { Health: nameof(BudgetHealth.OverBudget), Source: not "Spent" } signal ? signal.OverBudgetMinor : 0;

    // ---- Project cost summary -----------------------------------------------------------------------------------------------

    /// <param name="subProjectNames">Every sub-project of the project by id, so rows carry names.</param>
    public static CostSummaryDto BuildSummary(ProjectHeader project, IReadOnlyDictionary<Guid, string> subProjectNames, VarianceBasis basis,
        GroupedSums budget, GroupedSums actual, MeasuredAmounts commitment = default, ProgressForecastInputs? progress = null)
    {
        // Every line has exactly one item type, so the item-type groups add up to the whole project.
        var budgetTotal = Total(budget.ByItemType);
        var actualTotal = Total(actual.ByItemType);
        var position = new BudgetPosition(budgetTotal.On(basis), actualTotal.On(basis));

        var byItemType = Merge(budget.ByItemType, actual.ByItemType, group => group.ItemType ?? ItemType.Other)
            .Select(item =>
            {
                var itemPosition = PositionOf(item.Budget, item.Actual, basis);
                return new ItemTypeSummaryDto(item.Key.ToString(), CostingLabels.ItemTypeLabel(item.Key), itemPosition.BudgetMinor,
                    itemPosition.ActualMinor, itemPosition.RemainingMinor, itemPosition.UsedBps, itemPosition.Health.ToString());
            })
            .OrderBy(row => row.RemainingMinor).ThenBy(row => row.ItemType, StringComparer.Ordinal)
            .ToArray();

        var bySubProject = Merge(budget.BySubProject, actual.BySubProject, group => group.SubProjectId ?? Guid.Empty)
            .Select(item =>
            {
                var subPosition = PositionOf(item.Budget, item.Actual, basis);
                var subProjectId = item.Key == Guid.Empty ? (Guid?)null : item.Key;
                var name = subProjectId is null ? WholeProjectName : subProjectNames.GetValueOrDefault(item.Key, "Sub-project");
                return new SubProjectSummaryDto(subProjectId, name, subPosition.BudgetMinor, subPosition.ActualMinor, subPosition.RemainingMinor,
                    subPosition.UsedBps, subPosition.Health.ToString());
            })
            .OrderBy(row => row.RemainingMinor).ThenBy(row => row.Name, StringComparer.Ordinal)
            .ToArray();

        var commitments = Forecast(position, commitment.On(basis));
        var progressForecast = ProgressForecast(position.BudgetMinor, progress, basis);
        return new CostSummaryDto(project.Id, project.Name, project.Status, basis.ToString(), project.ContractPriceMinor,
            new BudgetPositionDto(position.BudgetMinor, position.ActualMinor, position.RemainingMinor, position.UsedBps, position.Health.ToString()),
            Margin(project.ContractPriceMinor, actualTotal.GrossMinor), Margin(project.ContractPriceMinor, budgetTotal.GrossMinor),
            BuildDivisions(budget, actual, basis), bySubProject, byItemType, commitments, progressForecast,
            Status(position, commitments, progressForecast));
    }

    /// <summary>
    /// The one verdict a project's health chip shows, in one place for the dashboard row and the Budget tab: the worst of money spent against
    /// the budget, the forecast with committed orders, and the forecast from the work done. When two signals are equally bad the one that
    /// has already happened (spent) wins. Between two overrunning forecasts, the larger overrun wins.
    /// </summary>
    public static HealthSignalDto Status(BudgetPosition spent, CommitmentPositionDto? commitments, ProgressForecastDto? progress)
    {
        var best = Signal(spent, "Spent");
        if (commitments is not null)
            best = Worse(best, Signal(new BudgetPosition(spent.BudgetMinor, commitments.ForecastMinor), "Committed"));
        if (progress is not null)
            best = Worse(best, Signal(new BudgetPosition(spent.BudgetMinor, progress.EstimateAtCompletionMinor), "Forecast"));
        return best;
    }

    /// <summary>The company row: the same rule over the totals, where the work-done forecast is the sum of the projects' overruns.</summary>
    private static HealthSignalDto TotalsStatus(BudgetPosition overall, CommitmentPositionDto? commitments, long forecastOverMinor)
    {
        var status = Status(overall, commitments, null);
        return forecastOverMinor > 0 && Severity(status.Health) < Severity(nameof(BudgetHealth.OverBudget))
            ? new HealthSignalDto(nameof(BudgetHealth.OverBudget), "Forecast", forecastOverMinor)
            : status;
    }

    private static HealthSignalDto Signal(BudgetPosition position, string source) =>
        new(position.Health.ToString(), source, Math.Max(0, -position.RemainingMinor));

    private static HealthSignalDto Worse(HealthSignalDto current, HealthSignalDto candidate) =>
        Severity(candidate.Health) > Severity(current.Health)
        || (current.Source != "Spent" && current.Health == nameof(BudgetHealth.OverBudget)
            && candidate.Health == current.Health && candidate.OverBudgetMinor > current.OverBudgetMinor)
            ? candidate : current;

    private static int Severity(string health) => health switch
    {
        nameof(BudgetHealth.OverBudget) => 4,
        nameof(BudgetHealth.Unbudgeted) => 3,
        nameof(BudgetHealth.NearLimit) => 2,
        nameof(BudgetHealth.OnTrack) => 1,
        _ => 0
    };

    /// <summary>
    /// The forecast (actual cost plus what is still committed) judged against the budget; null when nothing is committed, so a project
    /// with no open orders or subcontracts carries no extra figures. One place, so the dashboard row and the project page agree.
    /// </summary>
    public static CommitmentPositionDto? Forecast(BudgetPosition position, long committedMinor)
    {
        if (committedMinor <= 0) return null;
        var forecast = new BudgetPosition(position.BudgetMinor, checked(position.ActualMinor + committedMinor));
        return new CommitmentPositionDto(committedMinor, forecast.ActualMinor, forecast.RemainingMinor, forecast.Health.ToString());
    }

    /// <summary>
    /// Where the work done says the project will finish: the Progress tab's forecast at completion (<see cref="EarnedValueCalculator"/>, cost
    /// index method) set against the budget, both on the company's comparison basis. Null until some work is worth money, because without it
    /// there is nothing to forecast from. One place, so the dashboard row, the dashboard count and the project page agree, and agree with
    /// the Progress tab.
    /// </summary>
    public static ProgressForecastDto? ProgressForecast(long budgetMinor, ProgressForecastInputs? inputs, VarianceBasis basis)
    {
        if (inputs is null) return null;
        var earned = inputs.Earned.On(basis);
        // The budget and the work done are read in separate statements: a line added in between could leave the work worth more than the
        // budget. That moment shows no forecast rather than a wrong one.
        if (earned <= 0 || earned > budgetMinor) return null;

        var figures = EarnedValueCalculator.Calculate(budgetMinor, earned, inputs.Actual.On(basis), planned: null);
        return new ProgressForecastDto(figures.EstimateAtCompletionMinor, checked(figures.EstimateAtCompletionMinor - figures.BudgetAtCompletionMinor),
            figures.PercentCompleteBps ?? 0);
    }

    private static DivisionSummaryDto[] BuildDivisions(GroupedSums budget, GroupedSums actual, VarianceBasis basis)
    {
        // Lines with no division stay together whatever else they carry.
        var codes = Merge(budget.ByWbs, actual.ByWbs, group => (Division: group.Division ?? 0, Code: group.Division is null ? "" : group.WbsCode ?? ""));

        return codes
            .GroupBy(item => item.Key.Division)
            .Select(division =>
            {
                var number = division.Key == 0 ? (int?)null : division.Key;
                var divisionPosition = PositionOf(Sum(division.Select(item => item.Budget)), Sum(division.Select(item => item.Actual)), basis);
                var wbsRows = number is null
                    ? []
                    : division.Select(item => WbsRow(item.Key.Code, item.First, item.Budget, item.Actual, basis))
                        .OrderBy(row => row.RemainingMinor).ThenBy(row => row.WbsCode, StringComparer.Ordinal)
                        .ToArray();
                var name = number is null ? UnclassifiedName : WbsCatalog.MainScopeOf(number.Value) ?? $"Division {number}";
                return new DivisionSummaryDto(number, name, divisionPosition.BudgetMinor, divisionPosition.ActualMinor, divisionPosition.RemainingMinor,
                    divisionPosition.UsedBps, divisionPosition.Health.ToString(), wbsRows);
            })
            // Lines with no division are an allocation gap, not an overrun, so that group comes last.
            .OrderBy(row => row.Division is null ? 1 : 0).ThenBy(row => row.RemainingMinor).ThenBy(row => row.Division ?? int.MaxValue)
            .ToArray();
    }

    private static WbsSummaryDto WbsRow(string code, GroupedAmounts first, MeasuredAmounts budget, MeasuredAmounts actual, VarianceBasis basis)
    {
        var position = PositionOf(budget, actual, basis);
        var name = WbsCatalog.FindByCode(code)?.SubScope ?? first.SubScope ?? "Other work";
        return new WbsSummaryDto(code.Length == 0 ? null : code, name, position.BudgetMinor, position.ActualMinor, position.RemainingMinor,
            position.UsedBps, position.Health.ToString());
    }

    // ---- Helpers ------------------------------------------------------------------------------------------------------------

    private static BudgetPosition PositionOf(MeasuredAmounts budget, MeasuredAmounts actual, VarianceBasis basis) =>
        new(budget.On(basis), actual.On(basis));

    private static MeasuredAmounts Total(IEnumerable<GroupedAmounts> groups) =>
        Sum(groups.Select(group => new MeasuredAmounts(group.NetMinor, group.GrossMinor)));

    private static MeasuredAmounts Sum(IEnumerable<MeasuredAmounts> amounts) =>
        amounts.Aggregate(default(MeasuredAmounts), (total, next) => total + next);

    private static long? Margin(long? contractPriceMinor, long grossMinor) => contractPriceMinor is { } price ? checked(price - grossMinor) : null;

    private static long? AddOptional(long? total, long? value) => value is null ? total : checked((total ?? 0) + value.Value);

    /// <summary>Joins the budget groups and the actual groups on their key. A key present on one side only gets zero on the other.</summary>
    private static List<Merged<TKey>> Merge<TKey>(IEnumerable<GroupedAmounts> budget, IEnumerable<GroupedAmounts> actual,
        Func<GroupedAmounts, TKey> key) where TKey : notnull
    {
        var merged = new Dictionary<TKey, Merged<TKey>>();
        foreach (var group in budget)
        {
            var current = merged.GetValueOrDefault(key(group)) ?? new Merged<TKey>(key(group), group);
            current.Budget += new MeasuredAmounts(group.NetMinor, group.GrossMinor);
            merged[current.Key] = current;
        }

        foreach (var group in actual)
        {
            var current = merged.GetValueOrDefault(key(group)) ?? new Merged<TKey>(key(group), group);
            current.Actual += new MeasuredAmounts(group.NetMinor, group.GrossMinor);
            merged[current.Key] = current;
        }

        return [.. merged.Values];
    }

    private sealed class Merged<TKey>(TKey key, GroupedAmounts first)
    {
        public TKey Key { get; } = key;

        /// <summary>The first group seen for the key, which carries the names (for example a work-breakdown sub-scope).</summary>
        public GroupedAmounts First { get; } = first;

        public MeasuredAmounts Budget { get; set; }
        public MeasuredAmounts Actual { get; set; }
    }
}
