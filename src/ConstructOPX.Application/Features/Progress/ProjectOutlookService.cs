using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Projects;

namespace ConstructOPX.Application.Features.Progress;

/// <summary>One division's spending beside the value of the work it paid for.</summary>
/// <param name="EarnedMinor">What the work done is worth; null when the company has no progress module.</param>
/// <param name="AheadMinor">Spent minus earned: positive when more is spent than the recorded work is worth. Null with <paramref name="EarnedMinor"/>.</param>
/// <param name="NotUpdatedCount">How many of its budget lines nobody has recorded progress on.</param>
public sealed record DivisionOutlookDto(int? Division, string Name, long BudgetMinor, long ActualMinor, long? EarnedMinor, long? AheadMinor, int? PercentBps,
    int LineCount, int NotUpdatedCount);

/// <summary>
/// Where a project will finish and what stands behind it. Amounts are on the company's comparison basis; the margins use amounts with VAT, like
/// the contract price.
/// </summary>
/// <param name="Forecast">Where the work done says the project will finish; null until progress is recorded.</param>
/// <param name="ForecastMarginMinor">Contract price minus the forecast; null without a contract price or a forecast.</param>
/// <param name="EarnedMinor">What all the work recorded as done is worth; null when the company has no progress module.</param>
/// <param name="PlannedPercentBps">How much should be done by today; null without a plan.</param>
/// <param name="ProgressUpdatedOn">The latest date progress was recorded for.</param>
/// <param name="Divisions">Every division with a budget or a cost, the one whose spending is furthest ahead of its work first.</param>
public sealed record ProjectOutlookDto(Guid ProjectId, string ProjectName, string ProjectStatus, string Basis, long? ContractPriceMinor, BudgetPositionDto Position,
    CommitmentPositionDto? Commitments, ProgressForecastDto? Forecast, HealthSignalDto? HealthSignal, long? MarginAfterActualMinor, long? BudgetMarginMinor,
    long? ForecastMarginMinor, long? EarnedMinor, int? PercentCompleteBps, int? PlannedPercentBps, DateOnly? ProgressUpdatedOn, IReadOnlyList<DivisionOutlookDto> Divisions);

/// <param name="ProjectCount">How many projects are open: neither completed nor archived.</param>
/// <param name="AttentionCount">How many of them are over budget, forecast over, unbudgeted or near the limit.</param>
/// <param name="Project">The open one that needs a look first, by the dashboard's order; a completed one when no other is left, null when there is none.</param>
public sealed record CompanyOutlookDto(int ProjectCount, int AttentionCount, ProjectOutlookDto? Project);

/// <summary>
/// The answer a home page and a project page lead with. Nothing is calculated here that the Budget and Progress tabs do not already show: the
/// two reports are read and set side by side, so no page can disagree with another.
/// </summary>
public sealed class ProjectOutlookService(CostReportService costs, ProgressService progress, IOrganizationRepository organizations, ICurrentUser currentUser,
    IClock clock)
{
    /// <summary>The open project that needs a look first. A completed one can no longer be steered, so it leads only when no other is left.</summary>
    public async Task<CompanyOutlookDto> FirstAsync(CancellationToken cancellationToken)
    {
        var dashboard = await costs.DashboardAsync(new DashboardFilter(), page: null, cancellationToken);
        var open = dashboard.Projects.Where(project => project.Status != nameof(ProjectStatus.Completed)).ToArray();
        var first = open.FirstOrDefault() ?? dashboard.Projects.FirstOrDefault();
        return new CompanyOutlookDto(open.Length, open.Count(NeedsALook), first is null ? null : await GetAsync(first.Id, cancellationToken));
    }

    private static bool NeedsALook(DashboardProjectRowDto project) =>
        project.HealthSignal?.Health is nameof(BudgetHealth.OverBudget) or nameof(BudgetHealth.Unbudgeted) or nameof(BudgetHealth.NearLimit);

    public async Task<ProjectOutlookDto> GetAsync(Guid projectId, CancellationToken cancellationToken)
    {
        var cost = await costs.ProjectSummaryAsync(projectId, cancellationToken);
        var organization = await organizations.GetCurrentAsync(cancellationToken);
        // Everyone who sees costs sees progress today. Should that ever change, a role without progress gets the money figures alone.
        var work = organization.ActiveModules(clock.UtcNow).Allows(Permissions.ProgressRead) && Permissions.IsAllowed(currentUser.Roles, Permissions.ProgressRead)
            ? await progress.GetAsync(projectId, asOf: null, cancellationToken, inlineLineLimit: 0)
            : null;
        return Build(cost, work);
    }

    /// <param name="work">The Progress tab's report of the same project today, or null when the company has no progress module.</param>
    public static ProjectOutlookDto Build(CostSummaryDto cost, ProgressDto? work)
    {
        var earned = (work?.Divisions ?? []).ToDictionary(division => division.Division ?? 0);
        var divisions = cost.ByDivision
            .Where(division => division.BudgetMinor != 0 || division.ActualMinor != 0)
            .Select(division =>
            {
                var done = earned.GetValueOrDefault(division.Division ?? 0);
                long? earnedMinor = work is null ? null : done?.EarnedMinor ?? 0;
                return new DivisionOutlookDto(division.Division, division.Name, division.BudgetMinor, division.ActualMinor, earnedMinor,
                    division.ActualMinor - earnedMinor, done?.PercentBps, done?.LineCount ?? 0, done?.NotUpdatedCount ?? 0);
            })
            .OrderByDescending(division => division.AheadMinor ?? 0)
            .ThenBy(division => division.Division ?? int.MaxValue)
            .ToArray();

        // Without work done there is no forecast to take a margin from, only the budget again.
        var forecastMargin = cost.ProgressForecast is null ? null : work?.EarnedValue.ForecastMarginMinor;
        return new ProjectOutlookDto(cost.ProjectId, cost.ProjectName, cost.ProjectStatus, cost.Basis, cost.ContractPriceMinor, cost.Position, cost.Commitments,
            cost.ProgressForecast, cost.HealthSignal, cost.MarginAfterActualMinor, cost.BudgetMarginMinor, forecastMargin,
            work?.EarnedValue.EarnedMinor, work?.EarnedValue.PercentCompleteBps, work?.EarnedValue.PlannedPercentBps, work?.LastUpdatedOn, divisions);
    }
}
