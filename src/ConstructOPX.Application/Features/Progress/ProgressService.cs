using System.Globalization;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Application.Features.Projects;
using ConstructOPX.Application.Features.Schedule;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Progress;
using ConstructOPX.Domain.Features.Projects;

namespace ConstructOPX.Application.Features.Progress;

/// <summary>
/// Progress and earned value. A person says how far along each budget line is (an append-only entry per change); the report turns those
/// percentages into the value of the work done and sets it against what was spent and what was planned. Recording is all or nothing for
/// the whole batch, and a repeated request id returns the first result instead of recording again. The report is a fixed number of SQL
/// statements however many lines and entries a project has (five: the project, the company, the lines, the posted cost and the schedule's
/// activities, which decide whether the planned value follows the schedule).
/// </summary>
public sealed class ProgressService(IProgressRepository progress, IProgressReader reader, IProjectRepository projects, IBudgetLineRepository budgetLines,
    IOrganizationRepository organizations, ICurrentUser currentUser, IClock clock, IUnitOfWork unitOfWork, IAuditTrail audit, IScheduleReader schedule)
{
    /// <summary>The project's progress and earned value on a date (today when none is given; never a future date).</summary>
    public async Task<ProgressDto> GetAsync(Guid projectId, DateOnly? asOf, CancellationToken cancellationToken, int? inlineLineLimit = null)
    {
        var project = await LoadProject(projectId, cancellationToken);
        var organization = await organizations.GetCurrentAsync(cancellationToken);
        var today = organization.TodayLocal(clock.UtcNow);
        if (asOf is { } requested && requested > today) throw new ValidationFailedException("asOf", "Choose today or an earlier date.");
        var date = asOf ?? today;

        var rows = await reader.ListLinesAsync(projectId, date, cancellationToken);
        var actual = await reader.SumActualAsync(projectId, date, cancellationToken);
        var activities = await schedule.ListAsync(projectId, cancellationToken);
        var includeLines = inlineLineLimit is null || rows.Count <= Math.Clamp(inlineLineLimit.Value, 0, PageRequest.MaximumPageSize);
        return ProgressReportBuilder.Build(project, organization.VarianceBasis, date, rows, actual, activities, includeLines);
    }

    /// <summary>
    /// What the project's earned value would be with these percentages, from the same calculation as the report. Nothing is recorded, so a
    /// person can see what an update does to the forecast before saving it. A line that is no longer in the budget changes nothing.
    /// </summary>
    public async Task<EarnedValueDto> PreviewAsync(Guid projectId, PreviewProgressRequest request, CancellationToken cancellationToken)
    {
        var requested = request.Lines ?? [];
        if (requested.Count > ProgressRecorder.MaximumLinesPerBatch)
            throw new ValidationFailedException("lines", $"Change up to {ProgressRecorder.MaximumLinesPerBatch} lines at a time.");
        if (requested.Any(line => line.PercentBps is not (>= 0 and <= 10_000)))
            throw new ValidationFailedException("lines", "Enter a percent from 0 to 100.");

        var project = await LoadProject(projectId, cancellationToken);
        var organization = await organizations.GetCurrentAsync(cancellationToken);
        if (request.AsOfDate > organization.TodayLocal(clock.UtcNow)) throw new ValidationFailedException("asOfDate", "Choose today or an earlier date.");

        var percents = requested.GroupBy(line => line.BudgetLineId).ToDictionary(group => group.Key, group => group.Last().PercentBps);
        var rows = (await reader.ListLinesAsync(projectId, request.AsOfDate, cancellationToken))
            .Select(row => percents.TryGetValue(row.BudgetLineId, out var percent) ? row with { PercentBps = percent, LastUpdatedOn = request.AsOfDate } : row)
            .ToArray();
        var actual = await reader.SumActualAsync(projectId, request.AsOfDate, cancellationToken);
        var activities = await schedule.ListAsync(projectId, cancellationToken);
        return ProgressReportBuilder.Build(project, organization.VarianceBasis, request.AsOfDate, rows, actual, activities, includeLines: false).EarnedValue;
    }

    /// <summary>
    /// One page of the lines of one division, as the report's totals count them. <paramref name="division"/> is the division number, or "none" for
    /// the lines with no classification. Only that page is read, so the cost does not grow with the number of lines in the project.
    /// </summary>
    public async Task<PagedResult<ProgressLineDto>> LinesAsync(Guid projectId, string? division, DateOnly? asOf, PageRequest page, CancellationToken cancellationToken)
    {
        int? divisionNumber = null;
        if (!string.Equals(division?.Trim(), "none", StringComparison.OrdinalIgnoreCase))
        {
            if (!int.TryParse(division, NumberStyles.None, CultureInfo.InvariantCulture, out var number))
                throw new ValidationFailedException("division", "Choose a division, or \"none\" for the lines with no division.");
            divisionNumber = number;
        }

        _ = await LoadProject(projectId, cancellationToken);
        var organization = await organizations.GetCurrentAsync(cancellationToken);
        var today = organization.TodayLocal(clock.UtcNow);
        if (asOf is { } requested && requested > today) throw new ValidationFailedException("asOf", "Choose today or an earlier date.");

        var (total, rows) = await reader.ListDivisionLinesAsync(projectId, divisionNumber, asOf ?? today, page, cancellationToken);
        return PagedResult<ProgressLineDto>.Of(rows.Select(row => ProgressReportBuilder.ToLine(row, organization.VarianceBasis)).ToArray(), total, page);
    }

    /// <summary>A budget line's progress entries, newest first. Removed lines keep their history.</summary>
    public async Task<PagedResult<ProgressHistoryItemDto>> HistoryAsync(Guid budgetLineId, PageRequest page, CancellationToken cancellationToken)
    {
        _ = await budgetLines.GetAsync(budgetLineId, cancellationToken) ?? throw new NotFoundException("that budget line");
        return await reader.HistoryAsync(budgetLineId, page, cancellationToken);
    }

    /// <summary>Records the progress of several lines at once, all or nothing.</summary>
    public async Task<RecordProgressResult> RecordAsync(Guid projectId, RecordProgressRequest request, CancellationToken cancellationToken)
    {
        var project = await LoadProject(projectId, cancellationToken);

        var requestId = CostingInput.RequestId(request.ClientRequestId);
        if (requestId is not null && await progress.FindByClientRequestIdAsync(requestId, cancellationToken) is { Count: > 0 } original)
            return Original(original, project, request);

        try
        {
            return await RecordNewAsync(project, request, requestId, cancellationToken);
        }
        catch (Exception ex) when (requestId is not null && ex is DomainRuleException or ValidationFailedException or ConcurrencyConflictException)
        {
            // The same form submitted twice at once: the first was saved between this one's look-up and its save, so this one finds its
            // lines already at the percent it asked for, or the database refuses its duplicate entries. Answer it with what the first
            // recorded, as a repeat that arrived a moment later would be. Without such a record the refusal is a real one (an archived
            // project, a wrong percent) and is reported as it is.
            if (await progress.FindByClientRequestIdAsync(requestId, cancellationToken) is { Count: > 0 } first)
                return Original(first, project, request);
            throw;
        }
    }

    private async Task<RecordProgressResult> RecordNewAsync(Project project, RecordProgressRequest request, string? requestId, CancellationToken cancellationToken)
    {
        var organization = await organizations.GetCurrentAsync(cancellationToken);
        var now = clock.UtcNow;
        var today = organization.TodayLocal(now);

        // Only a batch the domain could accept loads anything: a request with thousands of lines is refused before they are looked up.
        var requested = request.Lines ?? [];
        var ids = requested.Count <= ProgressRecorder.MaximumLinesPerBatch ? requested.Select(line => line.BudgetLineId).Distinct().ToArray() : [];
        var lines = ids.Length == 0 ? new Dictionary<Guid, BudgetLine>() : await progress.GetActiveLinesAsync(project.Id, ids, cancellationToken);
        var latest = lines.Count == 0 ? new Dictionary<Guid, LatestProgress>() : await progress.GetLatestAsync(lines.Keys.ToArray(), cancellationToken);

        var changes = requested.Select(line => new ProgressChange(line.BudgetLineId, line.PercentBps ?? -1, line.Note, line.ExpectedPercentBps)).ToArray();
        var plan = ProgressRecorder.Plan(currentUser.TenantId, project, request.AsOfDate, today, changes, lines, latest, currentUser.UserId, requestId, now);

        progress.Add(plan.Entries);
        audit.Record("Progress.Recorded", nameof(Project), project.Id,
            $"Recorded progress on {plan.Entries.Count} budget line{(plan.Entries.Count == 1 ? "" : "s")} of {project.Name} as of " +
            $"{request.AsOfDate.ToString("d MMM yyyy", CultureInfo.InvariantCulture)}.");
        await unitOfWork.SaveChangesAsync(cancellationToken);
        return new RecordProgressResult(request.AsOfDate, plan.Entries.Count, now);
    }

    /// <summary>A repeated request id answers with the original result only when it was for the same project and date.</summary>
    private static RecordProgressResult Original(IReadOnlyList<ProgressEntry> entries, Project project, RecordProgressRequest request)
    {
        var first = entries[0];
        if (first.ProjectId != project.Id || first.AsOfDate != request.AsOfDate)
            throw new DomainRuleException("That request was already used for different progress. Reload the page and try again.");
        return new RecordProgressResult(first.AsOfDate, entries.Count, first.RecordedAtUtc);
    }

    private async Task<Project> LoadProject(Guid id, CancellationToken cancellationToken) =>
        await projects.GetAsync(id, cancellationToken) ?? throw new NotFoundException("that project");
}
