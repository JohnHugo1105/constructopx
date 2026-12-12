using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using Microsoft.AspNetCore.Mvc;

namespace ConstructOPX.Api.Endpoints;

/// <summary>Budget against actual cost: the dashboard of every project and the cost summary of one. All need costs.read.</summary>
public sealed class ReportEndpoints : IEndpointModule
{
    /// <summary>The dashboard shows this many projects at a time unless the caller asks for another page size.</summary>
    private const int DashboardPageSize = 20;

    public void Map(RouteGroupBuilder api)
    {
        api.MapFeature("/reports", "Reports").MapGet("/dashboard", async ([FromQuery] bool? includeArchived, [AsParameters] PageQuery page, CostReportService reports, CancellationToken ct) =>
            Results.Ok(await reports.DashboardAsync(includeArchived ?? false, new PageRequest(page.Page ?? 1, page.PageSize ?? DashboardPageSize), ct)))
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
