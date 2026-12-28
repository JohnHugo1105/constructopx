using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Progress;
using Microsoft.AspNetCore.Mvc;

namespace ConstructOPX.Api.Endpoints;

/// <summary>Budget against actual cost: the dashboard of every project and the cost summary of one. All need costs.read.</summary>
public sealed class ReportEndpoints : IEndpointModule
{
    /// <summary>The default size when a caller asks for a page without specifying its size.</summary>
    private const int DashboardPageSize = 20;

    public void Map(RouteGroupBuilder api)
    {
        var company = api.MapFeature("/reports", "Reports");

        company.MapGet("/dashboard", async ([FromQuery] bool? includeArchived, [FromQuery] string? search, [FromQuery] string? status,
                [AsParameters] PageQuery page, CostReportService reports, CancellationToken ct) =>
            Results.Ok(await reports.DashboardAsync(DashboardFilter.From(includeArchived, search, status),
                page.Page is null && page.PageSize is null ? null : new PageRequest(page.Page ?? 1, page.PageSize ?? DashboardPageSize), ct)))
            .RequirePermission(Permissions.CostsRead);

        // What a home page leads with: the open project that needs a look first, and why.
        company.MapGet("/outlook", async (ProjectOutlookService outlook, CancellationToken ct) => Results.Ok(await outlook.FirstAsync(ct)))
            .RequirePermission(Permissions.CostsRead);

        api.MapFeature("/projects/{id:guid}/outlook", "Reports")
            .MapGet("", async (Guid id, ProjectOutlookService outlook, CancellationToken ct) => Results.Ok(await outlook.GetAsync(id, ct)))
            .RequirePermission(Permissions.CostsRead);

        var summary = api.MapFeature("/projects/{id:guid}/cost-summary", "Reports");

        summary.MapGet("", async (Guid id, CostReportService reports, CancellationToken ct) => Results.Ok(await reports.ProjectSummaryAsync(id, ct)))
            .RequirePermission(Permissions.CostsRead);

        summary.MapGet("/export", async (Guid id, CostReportService reports, CancellationToken ct) =>
        {
            var file = await reports.ExportSummaryAsync(id, ct);
            return Results.File(file.Content, file.ContentType, file.FileName);
        }).RequirePermission(Permissions.CostsRead);
    }
}
