using System.Net;
using ConstructOPX.Api.Tests.Infrastructure;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Identity;
using ConstructOPX.Application.Features.Inventory;
using ConstructOPX.Application.Features.Shop;
using ConstructOPX.Application.Features.Subscriptions;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Domain.Features.Shop;
using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.Infrastructure.Persistence;
using ConstructOPX.TestSupport;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ConstructOPX.Api.Tests.Features;

public sealed class OperationsApiTests(ConstructOpxApiFactory factory) : IClassFixture<ConstructOpxApiFactory>
{
    private static readonly DateOnly Day = new(2026, 10, 8);
    private async Task<ApiClient> ClientAsync(Module included = Modules.All, AccessRole roles = AccessRole.Administrator)
    {
        var user = await TenantSeeder.CreateTenantAsync(factory, roles, included: included);
        var client = new ApiClient(factory);
        await client.SignInAsync(user.Username, user.Password);
        return client;
    }

    private static NewJob Job(long amount, MoneyAccount? account = MoneyAccount.Cash, string customer = "Builder") =>
        new(Guid.NewGuid(), new(Day, "Shop", "Cutting", account == null ? JobKind.Account : JobKind.Counter, customer, amount), account);

    [SqlServerFact]
    public async Task Unpaid_selection_cannot_unlock_api_or_session_and_a_second_tenant_cannot_cancel_it()
    {
        var admin = await TenantSeeder.CreateTenantAsync(factory, included: Module.None);
        await using var configured = factory.WithWebHostBuilder(builder => builder.UseSetting("Subscriptions:MonthlyMinor:Shop", "14900")
            .UseSetting("Subscriptions:Instructions", "Manual"));
        using var client = new ApiClient(configured);
        await client.SignInAsync(admin.Username, admin.Password);
        var selection = new PlanSelection(["Shop"], 1);
        var quote = await client.PostAsync<PlanQuote>("/api/subscription/quote", selection);
        Assert.Equal(14900, quote.TotalMinor);
        var order = selection with { ClientRequestId = "req", QuoteKey = quote.QuoteKey };
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/subscription/orders", order with { QuoteKey = "stale" })).StatusCode);
        var saved = await client.PostAsync<OrderView>("/api/subscription/orders", order);
        Assert.Equal(saved.Id, (await client.PostAsync<OrderView>("/api/subscription/orders", order)).Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync("/api/shop/jobs", Job(100))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/timeclock/devices")).StatusCode);
        Assert.DoesNotContain(Permissions.ShopManage, (await client.GetAsync<SessionDto>("/api/identity/session")).Permissions);
        using var other = await ClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/api/subscription/orders/{saved.Id}/cancel", new { saved.Version })).StatusCode);
        using var viewer = await ClientAsync(Modules.All, AccessRole.Viewer);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync("/api/shop/jobs")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync("/api/subscription")).StatusCode);
    }

    [SqlServerFact]
    public async Task Shop_clerk_can_collect_without_access_to_accounts_payroll_or_project_charges()
    {
        using var clerk = await ClientAsync(Modules.All, AccessRole.ShopClerk);
        await clerk.PostAsync<Saved>("/api/shop/jobs", Job(50000));
        var day = await clerk.GetAsync<ShopSummary>("/api/shop/day?date=2026-10-08");
        Assert.Equal(50000, day.CollectionsMinor);
        Assert.Null(day.Expected);
        var internalJob = new NewJob(Guid.NewGuid(), new(Day, "Shop", "Fitting", JobKind.Internal, "Site", 20000, ProjectId: Guid.NewGuid()));
        Assert.Equal(HttpStatusCode.Forbidden, (await clerk.PostAsync("/api/shop/jobs", internalJob)).StatusCode);
        foreach (var path in new[] { "/api/cash/day", "/api/subscription", "/api/supplies/issues", "/api/payroll-runs" })
            Assert.Equal(HttpStatusCode.Forbidden, (await clerk.GetAsync(path)).StatusCode);
    }

    [SqlServerFact]
    public async Task One_entry_updates_sales_accounts_and_close_without_counting_transfers()
    {
        using var client = await ClientAsync();
        const string url = "/api/shop/day?date=2026-10-08";
        var first = Job(1347000);
        var id = await client.PostAsync<Saved>("/api/shop/jobs", first);
        Assert.Equal(id, await client.PostAsync<Saved>("/api/shop/jobs", first));
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/shop/jobs", first with { Job = first.Job with { Quantity = 2 } })).StatusCode);
        var before = await factory.Sql.MeasureAsync(async () => { await client.GetAsync<ShopSummary>(url); });
        await client.PostAsync<Saved>("/api/shop/jobs", Job(366400));
        await client.PostAsync<Saved>("/api/shop/jobs", Job(250000, MoneyAccount.GCash));
        var expense = new RecordEntry(Guid.NewGuid(), new(EntryKind.Expense, Day, 241300, "Supplies", MoneyAccount.Cash, Department: "Shop"));
        await client.PostAsync<Saved>("/api/cash/entries", expense);
        await client.PostAsync<Saved>("/api/cash/entries", new RecordEntry(Guid.NewGuid(), new(EntryKind.Transfer, Day, 20000, "Transfer", MoneyAccount.GCash, MoneyAccount.Cash)));
        var after = await factory.Sql.MeasureAsync(async () => { await client.GetAsync<ShopSummary>(url); });
        Assert.Equal(before, after);
        Assert.Equal(8, after);
        var summary = await client.GetAsync<ShopSummary>(url);
        Assert.Equal(1963400, summary.SalesMinor);
        Assert.Equal(1963400, summary.CollectionsMinor);
        Assert.Equal(241300, summary.ExpensesMinor);
        Assert.Equal(new Balances(1492100, 230000, 0), summary.Expected);
        Assert.Equal(3, (await client.GetAsync<PagedResult<JobRow>>("/api/shop/jobs?pageSize=1")).Total);
        Assert.Equal(1722100, summary.NetMinor);
        var department = Assert.Single((await client.GetAsync<PagedResult<DepartmentSales>>("/api/shop/departments?date=2026-10-08")).Items);
        Assert.Equal(new Balances(1713400, 250000, 0), department.Collections);
        var close = new CloseDay(Guid.NewGuid(), Day, summary.Expected!, new(1492101, 230000, 0), null);
        Assert.False((await client.PostAsync("/api/cash/close", close)).IsSuccessStatusCode);
        await client.PostAsync<Saved>("/api/cash/close", close with { Explanation = "One centavo over" });
        Assert.Equal(1, (await client.GetAsync<ShopSummary>(url)).Variance!.CashMinor);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/cash/entries", expense with { ClientRequestId = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/cash/export")).StatusCode);
    }

    [SqlServerFact]
    public async Task Multi_job_billing_reserves_a_cheque_and_reopens_a_returned_payment()
    {
        using var client = await ClientAsync();
        var a = await client.PostAsync<Saved>("/api/shop/jobs", Job(775500, null));
        var b = await client.PostAsync<Saved>("/api/shop/jobs", Job(626200, null));
        var bill = new BillJobs(Guid.NewGuid(), [a.Id, b.Id]);
        await client.PostAsync<Saved>("/api/shop/statements", bill);
        var pay = new TakePayment(Guid.NewGuid(), new(EntryKind.Cheque, Day, 775500, "Customer payment", MoneyAccount.Bank,
            Due: Day, Reference: "Test"), [new(a.Id, 700000), new(b.Id, 75500)]);
        var receipt = await client.PostAsync<Saved>("/api/shop/payments", pay);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/shop/payments", pay with { ClientRequestId = Guid.NewGuid() })).StatusCode);
        var owed = (await client.GetAsync<PagedResult<Receivable>>("/api/shop/receivables")).Items.Single();
        Assert.Equal(775500, owed.PendingMinor);
        Assert.Equal(1401700, owed.BalanceMinor);
        var entry = (await client.GetAsync<PagedResult<EntryRow>>("/api/shop/payments")).Items.Single();
        var clear = new ResolveEntry(Guid.NewGuid(), receipt.Id, entry.Version, EntryState.Posted, Day, null);
        await client.PostAsync<Saved>("/api/shop/payments/change", clear);
        var statement = await client.GetAsync<BillingStatement>($"/api/shop/statements/{a.Id}");
        Assert.Equal(626200, statement.BalanceMinor);
        Assert.Equal("six thousand two hundred sixty-two pesos and 00/100", statement.BalanceInWords);
        await client.PostAsync<Saved>("/api/shop/payments/change", clear with { ClientRequestId = Guid.NewGuid(), Version = entry.Version + 1, State = EntryState.Returned, Reason = "Returned" });
        Assert.Equal(1401700, (await client.GetAsync<BillingStatement>($"/api/shop/statements/{b.Id}")).BalanceMinor);
        using var other = await ClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/shop/statements/{a.Id}")).StatusCode);
        Assert.Empty((await other.GetAsync<PagedResult<EntryRow>>("/api/cash/entries")).Items);
    }

    [SqlServerFact]
    public async Task Internal_release_posts_once_and_concurrent_payments_do_not_overcollect()
    {
        using var client = await ClientAsync();
        var project = await CostingTestKit.CreateProjectAsync(client);
        var job = new NewJob(Guid.NewGuid(), new(Day, "Shop", "Fabricate gate", JobKind.Internal, "Site", 30000, ProjectId: project.Id, Completed: true));
        var result = await client.PostAsync<Saved>("/api/shop/jobs", job);
        Assert.Equal(result, await client.PostAsync<Saved>("/api/shop/jobs", job));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ConstructOpxDbContext>();
        var cost = await db.Set<CostEntry>().IgnoreQueryFilters().SingleAsync(x => x.Origin == CostOrigin.Shop && x.OriginReferenceId == result.Id);
        Assert.Equal(30000, cost.GrossMinor);
        Assert.Equal(0, (await client.GetAsync<ShopSummary>("/api/shop/day?date=2026-10-08")).SalesMinor);
        var credit = await client.PostAsync<Saved>("/api/shop/jobs", Job(10000, null));
        Task<HttpResponseMessage> Pay() => client.PostAsync("/api/shop/payments", new TakePayment(Guid.NewGuid(),
            new(EntryKind.Collection, Day, 10000, "Payment", MoneyAccount.Cash), [new(credit.Id, 10000)]));
        var attempts = await Task.WhenAll(Pay(), Pay());
        Assert.Single(attempts, x => x.IsSuccessStatusCode);
        Assert.Single((await client.GetAsync<PagedResult<EntryRow>>("/api/shop/payments")).Items);
    }

    [SqlServerFact]
    public async Task Consumables_deplete_stock_once_and_a_correction_restores_the_linked_job_cost()
    {
        using var client = await ClientAsync();
        var worker = await WorkforceTestKit.HireAsync(client, "W-2");
        var item = await client.PostAsync<InventoryItemDto>("/api/inventory/items", new { description = "Cutting disc", category = "Consumable",
            quantity = 3, unit = "pc", unitCostMinor = 1200, purchaseDate = Day });
        await client.PostAsync<Saved>("/api/shop/jobs", Job(10000, null));
        var job = (await client.GetAsync<PagedResult<JobRow>>("/api/shop/jobs")).Items.Single();
        var request = new GiveStock(Guid.NewGuid(), worker.Id, item.Id, 2, "Shop", Day, JobNumber: job.Number);
        var result = await client.PostAsync<Saved>("/api/supplies/issues", request);
        Assert.Equal(result, await client.PostAsync<Saved>("/api/supplies/issues", request));
        Assert.False((await client.PostAsync("/api/supplies/issues", request with { ClientRequestId = Guid.NewGuid() })).IsSuccessStatusCode);
        Assert.Equal(2400, (await client.GetAsync<PagedResult<JobRow>>("/api/shop/jobs")).Items.Single().IssuedMinor);
        var issue = (await client.GetAsync<PagedResult<SupplyRow>>("/api/supplies/issues")).Items.Single();
        await client.PostAsync<Saved>("/api/supplies/returns", new ReturnStock(Guid.NewGuid(), result.Id, issue.Version, 2, "Unused", Day));
        Assert.Equal(0, (await client.GetAsync<PagedResult<JobRow>>("/api/shop/jobs")).Items.Single().IssuedMinor);
        Assert.Equal(3, (await client.GetAsync<InventoryItemDto>($"/api/inventory/items/{item.Id}")).TotalQuantity);
    }

    [SqlServerFact]
    public async Task Recurring_obligations_only_move_cash_on_settlement()
    {
        using var client = await ClientAsync(Module.Cash);
        var request = new RecordEntry(Guid.NewGuid(), new(EntryKind.Payable, Day, 150000, "Rent", MoneyAccount.Bank, Department: "Shop", Due: Day), 3);
        await client.PostAsync<Saved>("/api/cash/entries", request);
        var rows = await client.GetAsync<PagedResult<EntryRow>>("/api/cash/entries?open=true");
        Assert.Equal(3, rows.Total);
        Assert.Equal(Day.AddMonths(2), rows.Items[2].Due);
        Assert.Equal(0, (await client.GetAsync<ShopSummary>("/api/cash/day?date=2026-10-08")).ExpensesMinor);
        var first = rows.Items[0];
        await client.PostAsync<Saved>("/api/cash/entries/change", new ResolveEntry(Guid.NewGuid(), first.Id, first.Version, EntryState.Posted, Day, null));
        Assert.Equal(150000, (await client.GetAsync<ShopSummary>("/api/cash/day?date=2026-10-08")).ExpensesMinor);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/shop/jobs")).StatusCode);
    }

    [SqlServerFact]
    public async Task Employee_loans_keep_custody_out_of_warehouse_stock_and_returns_are_guarded()
    {
        using var client = await ClientAsync();
        var worker = await WorkforceTestKit.HireAsync(client, "W-1");
        var item = await client.PostAsync<InventoryItemDto>("/api/inventory/items", InventoryWorld.ToolBody());
        var command = new GiveStock(Guid.NewGuid(), worker.Id, item.Id, 2, "Shop", InventoryWorld.Bought);
        var loan = await client.PostAsync<Saved>("/api/supplies/issues", command);
        var balances = (await client.GetAsync<InventoryItemDto>($"/api/inventory/items/{item.Id}")).Balances;
        Assert.Contains(balances, b => b.Location == "Custody" && b.Quantity == 2);
        var row = (await client.GetAsync<PagedResult<SupplyRow>>("/api/supplies/issues?open=true")).Items.Single();
        var returned = new ReturnStock(Guid.NewGuid(), loan.Id, row.Version, 2, "Good", InventoryWorld.Bought);
        await client.PostAsync<Saved>("/api/supplies/returns", returned);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync("/api/supplies/returns", returned with { ClientRequestId = Guid.NewGuid() })).StatusCode);
        Assert.Empty((await client.GetAsync<PagedResult<SupplyRow>>("/api/supplies/issues?open=true")).Items);
    }
}
