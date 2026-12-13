using System.Diagnostics;
using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Progress;
using ConstructOPX.Infrastructure.Persistence;
using ConstructOPX.TestSupport;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;
using static ConstructOPX.Api.Tests.Features.CostingTestKit;

namespace ConstructOPX.Api.Tests.Features;

/// <summary>Real HTTP handlers and a disposable SQL Server database. Set CONSTRUCTOPX_STRESS=1 for the local volume run.</summary>
public sealed class ReportVolumeTests(ConstructOpxApiFactory factory, ITestOutputHelper output) : IClassFixture<ConstructOpxApiFactory>
{
    [SqlServerFact]
    public async Task Reports_preserve_per_line_rounding_and_bound_database_reads_as_history_grows()
    {
        var stress = Environment.GetEnvironmentVariable("CONSTRUCTOPX_STRESS") == "1";
        var size = stress ? 12_000 : 40;
        var (admin, user) = await SignedInAsync(factory);
        using var client = admin;
        var project = await CreateProjectAsync(client);
        var root = $"/api/projects/{project.Id}";
        const string dashboard = "/api/reports/dashboard";
        string[] routes = [dashboard, $"{root}/cost-summary", $"{root}/progress?inlineLineLimit=0",
            $"{root}/budget-lines?pageSize=20", $"{root}/cost-entries?pageSize=20", "/api/needs-action", "/api/needs-action/count"];

        await SeedAsync(project.Id, user, 1);
        var baseline = new Dictionary<string, long>();
        foreach (var route in routes)
        {
            await ReadAsync(client, route);
            var before = factory.Sql.Reads;
            await ReadAsync(client, route);
            baseline[route] = factory.Sql.Reads - before;
        }
        await SeedAsync(project.Id, user, size - 1);

        var progress = await client.GetAsync<ProgressDto>(routes[2]);
        var report = await client.GetAsync<DashboardDto>(dashboard);
        var row = Assert.Single(report.Projects);
        Assert.Equal(10_001L * size, row.BudgetMinor);
        Assert.Equal(5_000L * size, row.ActualMinor);
        // Half a centavo on every line rounds up individually. Rounding the project sum would lose money.
        Assert.Equal(5_001L * size, progress.EarnedValue.EarnedMinor);
        Assert.Equal(progress.EarnedValue.ForecastMinor, row.ProgressForecast!.EstimateAtCompletionMinor);
        Assert.Equal(row.ProgressForecast, (await client.GetAsync<CostSummaryDto>(routes[1])).ProgressForecast);

        var users = new List<ApiClient> { client };
        try
        {
            if (stress)
                for (var i = 1; i < 12; i++) users.Add(await AnotherSessionAsync(factory, user));
            var reads = new Dictionary<string, long>();
            foreach (var route in routes)
            {
                foreach (var browser in users) await ReadAsync(browser, route);
                var before = factory.Sql.Reads;
                var start = factory.Sql.Count;
                var expected = await ReadAsync(client, route);
                reads[route] = factory.Sql.Reads - before;
                output.WriteLine($"{route}: {factory.Sql.Count - start} SQL, {baseline[route]} -> {reads[route]} reader calls, {expected.Length} bytes");
                if (!stress) continue;
                foreach (var concurrency in new[] { 1, 4, 12 })
                {
                    var samples = await Task.WhenAll(users.Take(concurrency).Select(async browser =>
                    {
                        var times = new List<double>();
                        for (var pass = 0; pass < 5; pass++)
                        {
                            var watch = Stopwatch.StartNew();
                            var body = await ReadAsync(browser, route);
                            times.Add(watch.Elapsed.TotalMilliseconds);
                            Assert.True(expected.AsSpan().SequenceEqual(body), $"Response changed on {route}");
                        }
                        return times;
                    }));
                    var sorted = samples.SelectMany(list => list).Order().ToArray();
                    output.WriteLine($"  {concurrency} readers, {sorted.Length} requests, median {sorted[sorted.Length / 2]:F1} ms, max {sorted[^1]:F1} ms");
                }
            }

            Assert.Equal(baseline[dashboard], reads[dashboard]);
            Assert.Equal(baseline[routes[1]], reads[routes[1]]);
            Assert.Equal(baseline[routes[2]], reads[routes[2]]);
        }
        finally
        {
            foreach (var browser in users.Skip(1)) browser.Dispose();
        }
    }

    private static async Task<byte[]> ReadAsync(ApiClient client, string route)
    {
        using var response = await client.GetAsync(route);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadAsByteArrayAsync();
    }

    private async Task SeedAsync(Guid project, SeededUser user, int count)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ConstructOpxDbContext>();
        // Generate disjoint batches without paying for thousands of HTTP writes. The factory owns this throwaway database.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            DECLARE @ids TABLE (Id uniqueidentifier PRIMARY KEY);
            INSERT @ids SELECT TOP ({count}) NEWID() FROM sys.all_objects a CROSS JOIN sys.all_objects b;
            INSERT BudgetLines (Id, ProjectId, Description, ItemType, Quantity, Unit, UnitCostMinor, VatTreatment, VatRateBps,
                NetMinor, VatMinor, GrossMinor, EntryDate, Status, CreatedByUserId, TenantId, Version, CreatedAtUtc, UpdatedAtUtc)
            SELECT Id, {project}, 'Tie wire', 'Material', 1, 'roll', 10001, 'Exempt', 1200, 10001, 0, 10001, '20260201',
                'Active', {user.UserId}, {user.TenantId}, 0, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET() FROM @ids;
            INSERT CostEntries (Id, ProjectId, Description, ItemType, Quantity, Unit, UnitCostMinor, VatTreatment, VatRateBps,
                NetMinor, VatMinor, GrossMinor, EntryDate, Origin, SourceDealer, NormalizedSourceDealer, InvoiceNumber, NormalizedInvoiceNumber, Status,
                CreatedByUserId, TenantId, Version, CreatedAtUtc, UpdatedAtUtc)
            SELECT NEWID(), {project}, 'Tie wire', 'Material', 1, 'roll', 2500, 'Exempt', 1200, 2500, 0, 2500, d.dt, 'Manual',
                'Steel Supply', 'STEEL SUPPLY', CONCAT(d.dt, Id), CONCAT(d.dt, Id), 'Posted',
                {user.UserId}, {user.TenantId}, 0, SYSDATETIMEOFFSET(), SYSDATETIMEOFFSET()
            FROM @ids CROSS JOIN (VALUES ('20260203'), ('20260205')) d(dt);
            INSERT ProgressEntries (Id, TenantId, ProjectId, BudgetLineId, AsOfDate, PercentCompleteBps, RecordedByUserId, RecordedAtUtc)
            SELECT NEWID(), {user.TenantId}, {project}, Id, p.dt, p.bps, {user.UserId}, SYSDATETIMEOFFSET()
            FROM @ids CROSS JOIN (VALUES ('20260202', 1000), ('20260204', 3000), ('20260206', 5000)) p(dt,bps);
            """);
    }
}
