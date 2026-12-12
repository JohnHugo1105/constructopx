using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Shop;
using ConstructOPX.Domain.Common;

namespace ConstructOPX.Api.Endpoints;

public sealed class ShopEndpoints : IEndpointModule
{
    public sealed record Filter(string? Search, bool? Open, DateOnly? From, DateOnly? To, int? Page, int? PageSize)
    {
        public RegisterQuery Query()
        {
            if (To < From || Search?.Length > 200) throw new DomainRuleException("Check the dates and search text.");
            return new(Search, Open == true, From, To, new(Page ?? 1, PageSize ?? 25));
        }
    }

    public void Map(RouteGroupBuilder api)
    {
        var shop = api.MapFeature("/shop", "Shop");
        shop.MapGet("/jobs", ([AsParameters] Filter filter, IShopReader reader, CancellationToken ct) =>
            reader.JobsAsync(filter.Query(), ct)).RequirePermission(Permissions.ShopManage);
        shop.MapPost("/jobs", (NewJob request, ShopService service, CancellationToken ct) =>
            service.CreateAsync(request, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapPost("/jobs/change", (ChangeJob request, ShopService service, CancellationToken ct) =>
            service.ChangeAsync(request, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapPost("/statements", (BillJobs request, ShopService service, CancellationToken ct) =>
            service.BillAsync(request, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/statements/{id:guid}", (Guid id, ShopService service, CancellationToken ct) =>
            service.StatementAsync(id, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/receivables", ([AsParameters] PageQuery page, ShopService service, CancellationToken ct) =>
            service.ReceivablesAsync(page.ToRequest(), ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/departments", (DateOnly date, [AsParameters] PageQuery page, IShopReader reader, CancellationToken ct) =>
            reader.DepartmentsAsync(date, page.ToRequest(), ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/day", (DateOnly? date, ShopService service, CancellationToken ct) =>
            service.SummaryAsync(date, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/payments", ([AsParameters] Filter filter, IShopReader reader, CancellationToken ct) =>
            reader.EntriesAsync(filter.Query(), true, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapPost("/payments", (TakePayment request, ShopService service, CancellationToken ct) =>
            service.CollectAsync(request, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapPost("/payments/change", (ResolveEntry request, ShopService service, CancellationToken ct) =>
            service.ResolveAsync(request, true, ct)).RequirePermission(Permissions.ShopManage);
        shop.MapGet("/export", async ([AsParameters] Filter filter, RegisterExportService service, CancellationToken ct) =>
            Results.File(await service.ExportAsync(filter.Query(), true, ct), CsvExport.ContentType, "shop-jobs.csv")).RequirePermission(Permissions.ShopManage);

        var cash = api.MapFeature("/cash", "Cash and funding");
        cash.MapGet("/day", (DateOnly? date, ShopService service, CancellationToken ct) =>
            service.SummaryAsync(date, ct)).RequirePermission(Permissions.CashManage);
        cash.MapGet("/entries", ([AsParameters] Filter filter, IShopReader reader, CancellationToken ct) =>
            reader.EntriesAsync(filter.Query(), false, ct)).RequirePermission(Permissions.CashManage);
        cash.MapPost("/entries", (RecordEntry request, ShopService service, CancellationToken ct) =>
            service.RecordAsync(request, ct)).RequirePermission(Permissions.CashManage);
        cash.MapPost("/entries/change", (ResolveEntry request, ShopService service, CancellationToken ct) =>
            service.ResolveAsync(request, false, ct)).RequirePermission(Permissions.CashManage);
        cash.MapPost("/close", (CloseDay request, ShopService service, CancellationToken ct) =>
            service.CloseAsync(request, ct)).RequirePermission(Permissions.CashManage);
        cash.MapGet("/export", async ([AsParameters] Filter filter, RegisterExportService service, CancellationToken ct) =>
            Results.File(await service.ExportAsync(filter.Query(), false, ct), CsvExport.ContentType, "cash-register.csv")).RequirePermission(Permissions.CashManage);

        var supplies = api.MapFeature("/supplies", "Employee supplies");
        supplies.MapGet("/employees", (string? search, [AsParameters] PageQuery page, IShopReader reader, CancellationToken ct) =>
            reader.EmployeesAsync(search, page.ToRequest(), ct)).RequirePermission(Permissions.InventoryManage);
        supplies.MapGet("/items", (string? search, [AsParameters] PageQuery page, IShopReader reader, CancellationToken ct) =>
            reader.ItemsAsync(search, page.ToRequest(), ct)).RequirePermission(Permissions.InventoryManage);
        supplies.MapGet("/issues", ([AsParameters] Filter filter, IShopReader reader, CancellationToken ct) =>
            reader.IssuesAsync(filter.Query(), ct)).RequirePermission(Permissions.InventoryManage);
        supplies.MapPost("/issues", (GiveStock request, ShopService service, CancellationToken ct) =>
            service.GiveAsync(request, ct)).RequirePermission(Permissions.InventoryManage);
        supplies.MapPost("/returns", (ReturnStock request, ShopService service, CancellationToken ct) =>
            service.ReturnAsync(request, ct)).RequirePermission(Permissions.InventoryManage);
    }
}
