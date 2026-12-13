using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Progress;
using ConstructOPX.Domain.Features.Projects;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Progress;

/// <summary>
/// What the earned-value forecast on the dashboard and the project cost summary is worked out from, read the way the Progress tab reads it:
/// each active budget line's current percent (its latest entry on or before the date) and the posted cost dated on or before the date. At
/// most two statements, each returning one row per project. Round each line before summing, as on the Progress tab.
/// </summary>
internal sealed class ProgressForecastSource(ConstructOpxDbContext db) : IProgressForecastSource
{
    public async Task<IReadOnlyList<ProgressForecastInputs>> ForecastInputsAsync(Guid? projectId, bool includeArchived, DateOnly asOf,
        CancellationToken cancellationToken)
    {
        // Only projects that have any progress at all: the rest are neither read nor summed.
        var projects = db.Set<Project>().AsNoTracking();
        if (projectId is { } only) projects = projects.Where(project => project.Id == only);
        if (!includeArchived) projects = projects.Where(project => project.Status != ProjectStatus.Archived);
        var withProgress = projects.Where(project => db.Set<ProgressEntry>().Any(entry => entry.ProjectId == project.Id)).Select(project => project.Id);

        // Apply the positive-percent filter after selecting the latest entry so a reset to zero wins.
        var earned = await ProgressAmounts.AsOf(db, projectId, asOf)
            .Where(row => row.Percent > 0 && withProgress.Contains(row.ProjectId))
            .GroupBy(row => row.ProjectId)
            .Select(group => new ProjectAmounts(group.Key, group.Sum(row => row.EarnedNet), group.Sum(row => row.EarnedGross)))
            .ToListAsync(cancellationToken);
        if (earned.Count == 0) return [];

        var actuals = (await db.Set<CostEntry>().AsNoTracking()
                .Where(entry => entry.Status == CostEntryStatus.Posted && entry.EntryDate <= asOf && withProgress.Contains(entry.ProjectId))
                .GroupBy(entry => entry.ProjectId)
                .Select(group => new ProjectAmounts(group.Key, group.Sum(entry => entry.NetMinor), group.Sum(entry => entry.GrossMinor)))
                .ToListAsync(cancellationToken))
            .ToDictionary(item => item.ProjectId, item => new MeasuredAmounts(item.NetMinor, item.GrossMinor));

        return earned.Select(item => new ProgressForecastInputs(item.ProjectId, new MeasuredAmounts(item.NetMinor, item.GrossMinor),
            actuals.GetValueOrDefault(item.ProjectId))).ToArray();
    }
}
