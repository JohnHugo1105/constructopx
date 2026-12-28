using System.Net;
using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Progress;
using ConstructOPX.Application.Features.Projects;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.TestSupport;
using static ConstructOPX.Api.Tests.Features.CostingTestKit;
using static ConstructOPX.Api.Tests.Features.PurchasingTestKit;

namespace ConstructOPX.Api.Tests.Features;

/// <summary>
/// What a home page and a project page lead with, on the real API and SQL Server: the project that needs a look first, and where it will finish.
/// The figures must be the ones its Budget and Progress tabs show. Amounts are centavos without VAT, so net equals gross.
/// </summary>
public sealed class ProjectOutlookApiTests : IClassFixture<ConstructOpxApiFactory>
{
    private const string Feb10 = "2026-02-10";

    private readonly ConstructOpxApiFactory _factory;

    public ProjectOutlookApiTests(ConstructOpxApiFactory factory) => _factory = factory;

    private static Task<BudgetLineDto> PlanAsync(ApiClient client, Guid projectId, string description, long amount, string? code) =>
        client.PostAsync<BudgetLineDto>($"/api/projects/{projectId}/budget-lines", Line(description, unitCostMinor: amount, wbsCode: code));

    private static Task<CostEntryDto> SpendAsync(ApiClient client, Guid projectId, long amount, string? code) =>
        client.PostAsync<CostEntryDto>($"/api/projects/{projectId}/cost-entries", Cost("Spent", unitCostMinor: amount, wbsCode: code));

    private static async Task RecordAsync(ApiClient client, Guid projectId, Guid lineId, int percentBps) =>
        await client.ReadAsync<RecordProgressResult>(await client.PostAsync($"/api/projects/{projectId}/progress",
            new { asOfDate = Feb10, lines = new[] { new { budgetLineId = lineId, percentBps } } }));

    /// <summary>
    /// Concrete: 1,000,000 planned, half done, 700,000 spent (200,000 ahead of its work). Masonry: 400,000 planned, never updated, 50,000 spent.
    /// In all 1,400,000 planned, 500,000 of work done, 750,000 spent: the project is heading for 2,100,000, 700,000 over.
    /// </summary>
    private static async Task<ProjectDto> OverrunAsync(ApiClient client, string? name = null)
    {
        var project = await CreateProjectAsync(client, name, contractPriceMinor: 3_000_000);
        var slabs = await PlanAsync(client, project.Id, "Slabs", 1_000_000, "3300");
        await PlanAsync(client, project.Id, "Walls", 400_000, "4200");
        await SpendAsync(client, project.Id, 700_000, "3300");
        await SpendAsync(client, project.Id, 50_000, "4200");
        await RecordAsync(client, project.Id, slabs.Id, 5_000);
        return project;
    }

    private static async Task<ProjectDto> FinishAsync(ApiClient client, ProjectDto project)
    {
        var started = await client.PostAsync<ProjectDto>($"/api/projects/{project.Id}/start", new { version = project.Version });
        return await client.PostAsync<ProjectDto>($"/api/projects/{project.Id}/complete", new { version = started.Version });
    }

    [SqlServerFact]
    public async Task The_outlook_of_a_project_is_the_answer_its_budget_and_progress_tabs_give()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var project = await OverrunAsync(client);

        var outlook = await client.GetAsync<ProjectOutlookDto>($"/api/projects/{project.Id}/outlook");

        Assert.Equal(new ProgressForecastDto(2_100_000, 700_000, 3_571), outlook.Forecast);
        Assert.Equal(new HealthSignalDto("OverBudget", "Forecast", 700_000), outlook.HealthSignal);
        Assert.Equal((2_250_000L, 1_600_000L, 900_000L),
            (outlook.MarginAfterActualMinor!.Value, outlook.BudgetMarginMinor!.Value, outlook.ForecastMarginMinor!.Value));
        Assert.Equal(DateOnly.Parse(Feb10), outlook.ProgressUpdatedOn);
        Assert.Equal([(3, 200_000L, 1, 0), (4, 50_000L, 1, 1)],
            outlook.Divisions.Select(row => (row.Division!.Value, row.AheadMinor!.Value, row.LineCount, row.NotUpdatedCount)));

        var budget = await SummaryAsync(client, project.Id);
        Assert.Equal((budget.Position, budget.ProgressForecast, budget.HealthSignal, budget.MarginAfterActualMinor, budget.BudgetMarginMinor),
            (outlook.Position, outlook.Forecast, outlook.HealthSignal, outlook.MarginAfterActualMinor, outlook.BudgetMarginMinor));
        var progress = (await client.GetAsync<ProgressDto>($"/api/projects/{project.Id}/progress")).EarnedValue;
        Assert.Equal((500_000L, progress.EarnedMinor), (outlook.EarnedMinor, outlook.EarnedMinor!.Value));
        Assert.Equal((progress.ForecastMinor, progress.ForecastMarginMinor, progress.PercentCompleteBps, progress.PlannedPercentBps),
            (outlook.Forecast!.EstimateAtCompletionMinor, outlook.ForecastMarginMinor, outlook.PercentCompleteBps, outlook.PlannedPercentBps));
        // The project list's margin is the same figure.
        Assert.Equal(outlook.ForecastMarginMinor, (await DashboardRowAsync(client, project.Id)).ForecastMarginMinor);
    }

    [SqlServerFact]
    public async Task The_company_outlook_leads_with_the_project_that_needs_a_look_first_and_counts_the_rest()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;

        var empty = await client.GetAsync<CompanyOutlookDto>("/api/reports/outlook");
        Assert.Equal(new CompanyOutlookDto(0, 0, null), empty);

        // On track, near its limit, spent without a budget, and forecast far over: the last one leads, and three of the four need attention.
        var calm = await CreateProjectAsync(client, "A calm one");
        await PlanAsync(client, calm.Id, "Slabs", 100_000, "3300");
        var near = await CreateProjectAsync(client, "B near its limit");
        await PlanAsync(client, near.Id, "Slabs", 100_000, "3300");
        await SpendAsync(client, near.Id, 95_000, "3300");
        var unplanned = await CreateProjectAsync(client, "C without a budget");
        await SpendAsync(client, unplanned.Id, 5_000, "3300");
        var over = await OverrunAsync(client, "D heading over");
        await ArchiveAsync(client, await OverrunAsync(client, "E archived"));
        // Finished over its budget: 1,450,000 spent of 1,400,000. Nothing about it can be steered any more, so it neither leads nor counts.
        var finished = await OverrunAsync(client, "A finished one");
        await SpendAsync(client, finished.Id, 700_000, "3300");
        finished = await FinishAsync(client, finished);

        var company = await client.GetAsync<CompanyOutlookDto>("/api/reports/outlook");

        Assert.Equal((4, 3, over.Id), (company.ProjectCount, company.AttentionCount, company.Project!.ProjectId));
        // The first open row of the project list, and the same outlook its own page shows.
        Assert.Equal([finished.Id, over.Id], (await client.GetAsync<DashboardDto>("/api/reports/dashboard")).Projects.Take(2).Select(row => row.Id));
        var own = await client.GetAsync<ProjectOutlookDto>($"/api/projects/{over.Id}/outlook");
        Assert.Equal((own.Position, own.Forecast, own.ForecastMarginMinor), (company.Project.Position, company.Project.Forecast, company.Project.ForecastMarginMinor));
        Assert.Equal(own.Divisions, company.Project.Divisions);
    }

    [SqlServerFact]
    public async Task A_company_whose_projects_are_all_finished_still_sees_how_the_last_one_ended()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var finished = await FinishAsync(client, await OverrunAsync(client));

        var company = await client.GetAsync<CompanyOutlookDto>("/api/reports/outlook");

        Assert.Equal((0, 0, finished.Id, "Completed"), (company.ProjectCount, company.AttentionCount, company.Project!.ProjectId, company.Project.ProjectStatus));
    }

    [SqlServerFact]
    public async Task A_company_without_the_planning_feature_gets_its_money_figures_and_no_progress()
    {
        var user = await TenantSeeder.CreateTenantAsync(_factory, included: Modules.Legacy & ~Module.Planning);
        using var client = new ApiClient(_factory);
        await client.SignInAsync(user.Username, user.Password);
        var project = await CreateProjectAsync(client, contractPriceMinor: 3_000_000);
        await PlanAsync(client, project.Id, "Slabs", 1_000_000, "3300");
        await SpendAsync(client, project.Id, 700_000, "3300");

        var outlook = await client.GetAsync<ProjectOutlookDto>($"/api/projects/{project.Id}/outlook");

        Assert.Equal(new BudgetPositionDto(1_000_000, 700_000, 300_000, 7_000, "OnTrack"), outlook.Position);
        Assert.Null(outlook.Forecast);
        Assert.Null(outlook.ForecastMarginMinor);
        Assert.Null(outlook.PercentCompleteBps);
        var division = Assert.Single(outlook.Divisions);
        Assert.Equal((700_000L, (long?)null, (long?)null), (division.ActualMinor, division.EarnedMinor, division.AheadMinor));
        Assert.Equal(project.Id, (await client.GetAsync<CompanyOutlookDto>("/api/reports/outlook")).Project!.ProjectId);
    }

    [SqlServerFact]
    public async Task The_outlook_is_for_people_who_can_read_costs_and_never_shows_another_companys_project()
    {
        var (admin, user) = await SignedInAsync(_factory);
        using var _a = admin;
        var project = await OverrunAsync(admin);
        string[] urls = ["/api/reports/outlook", $"/api/projects/{project.Id}/outlook"];

        foreach (var role in new[] { AccessRole.ProjectManager, AccessRole.CostEngineer, AccessRole.Accountant, AccessRole.Viewer })
        {
            var (reader, _) = await SignedInAsync(_factory, role, user.TenantId);
            using var _r = reader;
            foreach (var url in urls) Assert.Equal(HttpStatusCode.OK, (await reader.GetAsync(url)).StatusCode);
        }
        foreach (var role in new[] { AccessRole.WarehouseKeeper, AccessRole.HrOfficer })
        {
            var (outsider, _) = await SignedInAsync(_factory, role, user.TenantId);
            using var _o = outsider;
            foreach (var url in urls) Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync(url)).StatusCode);
        }

        var (theirs, _) = await SignedInAsync(_factory);
        using var _t = theirs;
        Assert.Equal(HttpStatusCode.NotFound, (await theirs.GetAsync(urls[1])).StatusCode);
        Assert.Equal(new CompanyOutlookDto(0, 0, null), await theirs.GetAsync<CompanyOutlookDto>(urls[0]));
    }

    [SqlServerFact]
    public async Task The_outlook_costs_the_same_statements_however_many_projects_lines_and_costs_there_are()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var first = await OverrunAsync(client, "Zulu first");
        async Task<(int Company, int Project)> MeasureAsync() => (
            await StatementsAsync(_factory, async () => Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/reports/outlook")).StatusCode)),
            await StatementsAsync(_factory, async () => Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/projects/{first.Id}/outlook")).StatusCode)));
        var small = await MeasureAsync();

        for (var index = 0; index < 8; index++) await OverrunAsync(client, $"More {index}");
        for (var index = 0; index < 25; index++)
        {
            await PlanAsync(client, first.Id, $"Extra {index}", 1_000 + index, index % 2 == 0 ? "3200" : "9700");
            await SpendAsync(client, first.Id, 500 + index, index % 2 == 0 ? "3200" : "5100");
        }
        var large = await MeasureAsync();
        var bytes = (await (await client.GetAsync("/api/reports/outlook")).Content.ReadAsByteArrayAsync()).Length;

        Assert.Equal(small, large);
        // A project: its cost summary (8, one for each commitment source, two for the forecast), the company, and its progress report (5).
        // The company: the dashboard first (4, the sources and two for the forecast), then the outlook of the project that leads it.
        var sources = _factory.CommitmentSourceCount();
        var project = 8 + sources + 2 + 1 + 5;
        Assert.Equal((4 + sources + 2 + project, project), large);
        // One project's divisions, never its lines and never the other projects' rows.
        Assert.True(bytes < 4_000, $"{bytes} bytes.");
    }
}
