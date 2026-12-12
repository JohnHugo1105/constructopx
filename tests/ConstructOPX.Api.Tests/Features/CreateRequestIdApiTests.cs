using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Application.Features.Payroll;
using ConstructOPX.Application.Features.Projects;
using ConstructOPX.Application.Features.Suppliers;
using ConstructOPX.TestSupport;
using static ConstructOPX.Api.Tests.Features.CostingTestKit;

namespace ConstructOPX.Api.Tests.Features;

/// <summary>
/// A double tap or a retry after a dropped connection sends the same create twice. For a project, a user, a firm and a holiday the
/// second send must answer with the record the first made, never a duplicate and never a "name is taken" error (audit WEB-3).
/// </summary>
public sealed class CreateRequestIdApiTests : IClassFixture<ConstructOpxApiFactory>
{
    private readonly ConstructOpxApiFactory _factory;

    public CreateRequestIdApiTests(ConstructOpxApiFactory factory) => _factory = factory;

    [SqlServerFact]
    public async Task Sending_the_same_project_twice_makes_one_project()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var body = new
        {
            name = "Tower R", client = "ACME Realty", location = "Cebu City", contractPriceMinor = 5_000_000_00, startDate = "2026-01-05",
            targetEndDate = (string?)null, clientRequestId = "project-form-1"
        };

        var first = await client.PostAsync<ProjectDto>("/api/projects", body);
        var second = await client.PostAsync<ProjectDto>("/api/projects", body);

        Assert.Equal(first.Id, second.Id);
        Assert.Equal(first.Version, second.Version);
        var list = await client.GetAsync<PagedResult<ProjectListItemDto>>("/api/projects?search=Tower R");
        Assert.Single(list.Items);
    }

    [SqlServerFact]
    public async Task Sending_the_same_firm_twice_makes_one_firm()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var body = new
        {
            name = "Retry Steel Corp.", isSupplier = true, isSubcontractor = false, tin = (string?)null, contactPerson = (string?)null, phone = (string?)null,
            email = (string?)null, address = (string?)null, notes = (string?)null, version = 0, clientRequestId = "firm-form-1"
        };

        var first = await client.PostAsync<SupplierDto>("/api/suppliers", body);
        var second = await client.PostAsync<SupplierDto>("/api/suppliers", body);

        Assert.Equal(first.Id, second.Id);
        var list = await client.GetAsync<PagedResult<SupplierListItemDto>>("/api/suppliers?search=Retry Steel");
        Assert.Single(list.Items);
    }

    [SqlServerFact]
    public async Task Sending_the_same_user_twice_makes_one_user()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var username = TenantSeeder.Unique("retry");
        var body = new
        {
            username, displayName = "Rita Retry", email = (string?)null, password = "Temporary-pass-123", roles = new[] { "Viewer" },
            clientRequestId = "user-form-1"
        };

        var first = await client.PostAsync<UserDto>("/api/users", body);
        var second = await client.PostAsync<UserDto>("/api/users", body);

        Assert.Equal(first.Id, second.Id);
        Assert.Equal(1, (await client.GetAsync<List<UserDto>>("/api/users")).Count(user => user.Username == username));
    }

    [SqlServerFact]
    public async Task Sending_the_same_holiday_twice_makes_one_holiday()
    {
        var (client, _) = await SignedInAsync(_factory);
        using var _c = client;
        var body = new { date = "2027-06-12", name = "Independence Day", type = "Regular", clientRequestId = "holiday-form-1" };

        var first = await client.PostAsync<CompanyHolidayDto>("/api/payroll-holidays", body);
        var second = await client.PostAsync<CompanyHolidayDto>("/api/payroll-holidays", body);

        Assert.Equal(first.Id, second.Id);
        Assert.Equal(first.Version, second.Version);
        var holidays = (await client.GetAsync<HolidayCalendarDto>("/api/payroll-holidays?year=2027")).Holidays;
        Assert.Equal(1, holidays.Count(holiday => holiday.Date == new DateOnly(2027, 6, 12)));
    }

    [SqlServerFact]
    public async Task A_request_id_used_in_another_company_is_not_a_match()
    {
        var (first, _) = await SignedInAsync(_factory);
        using var _f = first;
        var (second, _) = await SignedInAsync(_factory);
        using var _s = second;
        var body = new { name = "Shared Id Tower", client = (string?)null, location = (string?)null, contractPriceMinor = (long?)null, startDate = "2026-01-05", clientRequestId = "same-id" };

        var one = await first.PostAsync<ProjectDto>("/api/projects", body);
        var two = await second.PostAsync<ProjectDto>("/api/projects", body);

        Assert.NotEqual(one.Id, two.Id);
    }
}
