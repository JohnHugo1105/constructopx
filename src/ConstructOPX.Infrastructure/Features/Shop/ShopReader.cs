using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Shop;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Inventory;
using ConstructOPX.Domain.Features.Shop;
using ConstructOPX.Domain.Features.Workforce;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Shop;

internal sealed class ShopReader(ConstructOpxDbContext db, IShopRepository store, ICurrentUser user) : IShopReader
{
    private IQueryable<ShopJob> Jobs => db.Set<ShopJob>().AsNoTracking();
    private IQueryable<AccountEntry> Entries => db.Set<AccountEntry>().AsNoTracking();

    private static async Task<PagedResult<T>> PageAsync<T>(IQueryable<T> rows, PageRequest page, CancellationToken ct)
    {
        var total = await rows.CountAsync(ct);
        return PagedResult<T>.Of(await rows.Skip(page.Skip).Take(page.SafePageSize).ToArrayAsync(ct), total, page);
    }

    private static IQueryable<JobRow> Rows(IQueryable<ShopJob> query) => query.Select(j => new JobRow(
        j.Id, j.Version, j.Number, j.Department, j.Customer, j.Description, j.Kind, j.Stage, j.Date, j.Due, j.Promised, j.Reference,
        j.Statement, j.Address, j.Tin, j.Notes, j.Quantity, j.Unit, j.UnitPriceMinor, j.DiscountMinor, j.CommissionMinor,
        j.LaborMinor, j.MaterialsMinor, j.IssuedMinor, j.AmountMinor, j.PaidMinor, j.PendingMinor,
        j.Kind == JobKind.Internal || j.Stage == JobStage.Void ? 0 : j.AmountMinor - j.PaidMinor,
        j.Kind == JobKind.Internal || j.Stage == JobStage.Void ? null : j.AmountMinor - j.CommissionMinor - j.LaborMinor - j.MaterialsMinor - j.IssuedMinor,
        j.Tax, j.VatMinor, j.Currency, j.VoidReason));

    public Task<PagedResult<JobRow>> JobsAsync(RegisterQuery query, CancellationToken ct)
    {
        var rows = Jobs;
        if (query.Open) rows = rows.Where(j => j.Stage != JobStage.Void && (j.Stage != JobStage.Released ||
            (j.Kind != JobKind.Internal && j.AmountMinor > j.PaidMinor)));
        if (query.From != null) rows = rows.Where(j => j.Date >= query.From);
        if (query.To != null) rows = rows.Where(j => j.Date <= query.To);
        if (query.Search?.Trim() is { Length: > 0 } text)
            rows = rows.Where(j => j.Customer.Contains(text) || j.Number.Contains(text) || j.Description.Contains(text) ||
                j.Department.Contains(text) || j.Statement!.Contains(text) || j.Reference!.Contains(text));
        return PageAsync(Rows(rows.OrderByDescending(j => j.Date).ThenByDescending(j => j.Number)), query.Page, ct);
    }

    public Task<PagedResult<EntryRow>> EntriesAsync(RegisterQuery query, bool collectionsOnly, CancellationToken ct)
    {
        var rows = Entries;
        if (collectionsOnly) rows = rows.Where(e => e.Kind == EntryKind.Collection || e.Kind == EntryKind.Cheque);
        if (query.Open) rows = rows.Where(e => e.State == EntryState.Pending);
        if (query.From != null) rows = rows.Where(e => (e.Due ?? e.Date) >= query.From);
        if (query.To != null) rows = rows.Where(e => (e.Due ?? e.Date) <= query.To);
        if (query.Search?.Trim() is { Length: > 0 } text)
            rows = rows.Where(e => e.Description.Contains(text) || e.Payee!.Contains(text) || e.Reference!.Contains(text) || e.Department!.Contains(text));
        var ordered = query.Open ? rows.OrderBy(e => e.Due).ThenBy(e => e.Id) :
            rows.OrderByDescending(e => e.Date).ThenByDescending(e => e.CreatedAtUtc).ThenBy(e => e.Id);
        return PageAsync(ordered.Select(e => new EntryRow(e.Id, e.Version, e.Kind, e.State, e.Date, e.Due, e.PostedOn,
            e.ReversedOn, e.Description, e.Account, e.Destination, e.AmountMinor, e.Department, e.Reference, e.Payee, e.Tin,
            e.Address, e.Tax, e.VatMinor, e.Currency, e.Reason)), query.Page, ct);
    }

    public Task<PagedResult<SupplyRow>> IssuesAsync(RegisterQuery query, CancellationToken ct)
    {
        var rows = db.Set<StockIssue>().AsNoTracking();
        if (query.Open) rows = rows.Where(x => x.Outstanding > 0);
        if (query.From != null) rows = rows.Where(x => x.Date >= query.From);
        if (query.To != null) rows = rows.Where(x => x.Date <= query.To);
        if (query.Search?.Trim() is { Length: > 0 } text)
            rows = rows.Where(x => x.Employee.Contains(text) || x.Item.Contains(text) || x.Department.Contains(text));
        return PageAsync(rows.OrderByDescending(x => x.Date).ThenByDescending(x => x.CreatedAtUtc).ThenBy(x => x.Id)
            .Select(x => new SupplyRow(x.Id, x.Version, x.Employee, x.Item, x.Unit, x.Department, x.Date, x.Due, x.ReturnedOn,
                x.Quantity, x.Outstanding, x.Loan, x.Inspection, db.Set<ShopJob>().Where(j => j.Id == x.JobId).Select(j => j.Number).FirstOrDefault())), query.Page, ct);
    }

    public Task<PagedResult<PartyOption>> EmployeesAsync(string? search, PageRequest page, CancellationToken ct)
    {
        var rows = db.Set<Worker>().Where(w => w.Status == WorkerStatus.Active);
        if (search?.Trim() is { Length: > 0 } text)
            rows = rows.Where(w => w.FirstName.Contains(text) || w.LastName.Contains(text) || w.EmployeeNumber.Contains(text));
        return PageAsync(rows.OrderBy(w => w.LastName).ThenBy(w => w.Id)
            .Select(w => new PartyOption(w.Id, w.LastName + ", " + w.FirstName + " · " + w.EmployeeNumber, false, false)), page, ct);
    }

    public Task<PagedResult<PartyOption>> ItemsAsync(string? search, PageRequest page, CancellationToken ct)
    {
        var shop = user.Grants.HasFlag(Domain.Features.Subscriptions.Module.Shop);
        var rows = db.Set<InventoryItem>().Where(x => x.Status == InventoryItemStatus.Active &&
            (x.Category == InventoryCategory.Tool || x.Category == InventoryCategory.Consumable) && x.Balances.Any(b => b.LocationKey == "W"));
        if (search?.Trim() is { Length: > 0 } text) rows = rows.Where(x => x.Description.Contains(text));
        return PageAsync(rows.OrderBy(x => x.Description).ThenBy(x => x.Id)
            .Select(x => new PartyOption(x.Id, x.Description + " · " + (x.Category == InventoryCategory.Tool ? "Loan" : "Consumable") + " · " + x.Unit,
                x.Category == InventoryCategory.Tool, shop && x.Category == InventoryCategory.Consumable)), page, ct);
    }

    public Task<PagedResult<Receivable>> ReceivablesAsync(DateOnly today, PageRequest page, CancellationToken ct) =>
        PageAsync(Jobs.Where(j => j.Stage != JobStage.Void && j.Kind != JobKind.Internal && j.AmountMinor > j.PaidMinor)
            .GroupBy(j => new { j.Customer, j.Tin }).OrderBy(g => g.Key.Customer).ThenBy(g => g.Key.Tin)
            .Select(g => new Receivable(g.Key.Customer, g.Key.Tin, g.Sum(j => j.AmountMinor - j.PaidMinor),
                g.Sum(j => j.PendingMinor), g.Sum(j => j.Due < today ? j.AmountMinor - j.PaidMinor : 0))), page, ct);

    public Task<PagedResult<DepartmentSales>> DepartmentsAsync(DateOnly date, PageRequest page, CancellationToken ct)
    {
        // Sales belong to the job date. Payments can arrive later and span departments, including days with no new jobs.
        var work = Jobs.Where(j => j.Date == date && j.Stage != JobStage.Void)
            .Select(j => new
            {
                j.Department, Jobs = 1, Sales = j.Kind == JobKind.Internal ? 0 : j.AmountMinor,
                Internal = j.Kind == JobKind.Internal ? j.AmountMinor : 0,
                Cost = j.MaterialsMinor + j.IssuedMinor + j.LaborMinor + j.CommissionMinor,
                Contribution = j.Kind == JobKind.Internal ? 0 : j.AmountMinor - j.CommissionMinor - j.LaborMinor - j.MaterialsMinor - j.IssuedMinor,
                Cash = 0L, Wallet = 0L, Bank = 0L
            });
        var collections = from e in Entries
                          where e.PostedOn != null && (e.PostedOn == date || e.ReversedOn == date)
                          from share in e.Shares
                          join job in Jobs on share.JobId equals job.Id
                          let value = (e.PostedOn == date ? share.AmountMinor : 0) - (e.ReversedOn == date ? share.AmountMinor : 0)
                          select new
                          {
                              job.Department, Jobs = 0, Sales = 0L, Internal = 0L, Cost = 0L, Contribution = 0L,
                              Cash = e.Account == MoneyAccount.Cash ? value : 0,
                              Wallet = e.Account == MoneyAccount.GCash ? value : 0,
                              Bank = e.Account == MoneyAccount.Bank ? value : 0
                          };
        return PageAsync(work.Concat(collections).GroupBy(x => x.Department).OrderBy(g => g.Key)
            .Select(g => new DepartmentSales(g.Key, g.Sum(x => x.Jobs), g.Sum(x => x.Sales),
                g.Sum(x => x.Internal), g.Sum(x => x.Cost), g.Sum(x => x.Contribution),
                new Balances(g.Sum(x => x.Cash), g.Sum(x => x.Wallet), g.Sum(x => x.Bank)))), page, ct);
    }

    public async Task<BillingStatement> StatementAsync(Guid job, string company, CancellationToken ct)
    {
        var number = await Jobs.Where(x => x.Id == job).Select(x => x.Statement).SingleOrDefaultAsync(ct) ?? throw new NotFoundException("the billing request");
        var rows = await Rows(Jobs.Where(x => x.Statement == number).OrderBy(x => x.Date).ThenBy(x => x.Number)).Take(100).ToArrayAsync(ct);
        var date = await Jobs.Where(x => x.Id == job).Select(x => x.BilledOn!.Value).SingleAsync(ct);
        var total = rows.Where(x => x.Stage != JobStage.Void).Sum(x => x.AmountMinor);
        var paid = rows.Sum(x => x.PaidMinor);
        return new(company, number, date, rows, total, paid, total - paid, PesoWords.Format(total - paid));
    }

    public async Task<ShopSummary> SummaryAsync(DateOnly date, DateOnly today, string currency, bool shop, bool cash, CancellationToken ct)
    {
        var day = shop ? await Jobs.Where(j => j.Date == date && j.Stage != JobStage.Void).GroupBy(_ => 1)
            .Select(g => new
            {
                Jobs = g.Count(), Sales = g.Sum(j => j.Kind == JobKind.Internal ? 0 : j.AmountMinor),
                Internal = g.Sum(j => j.Kind == JobKind.Internal ? j.AmountMinor : 0),
                Contribution = g.Sum(j => j.Kind == JobKind.Internal ? 0 : j.AmountMinor - j.CommissionMinor - j.MaterialsMinor - j.IssuedMinor - j.LaborMinor)
            }).SingleOrDefaultAsync(ct) : null;
        var owed = shop ? await Jobs.Where(j => j.Kind != JobKind.Internal && j.Stage != JobStage.Void && j.AmountMinor > j.PaidMinor)
            .GroupBy(_ => 1).Select(g => new
            {
                Balance = g.Sum(x => x.AmountMinor - x.PaidMinor), Pending = g.Sum(x => x.PendingMinor),
                Late = g.Sum(x => x.Due < today ? x.AmountMinor - x.PaidMinor : 0)
            }).SingleOrDefaultAsync(ct) : null;
        var flows = await Entries.Where(e => e.PostedOn != null && (e.PostedOn == date || e.ReversedOn == date) &&
                (cash || e.Kind == EntryKind.Cheque || e.Kind == EntryKind.Collection))
            .GroupBy(e => new { e.Account, e.Kind }).Select(g => new { g.Key.Account, g.Key.Kind,
                Value = g.Sum(e => (e.PostedOn == date ? e.AmountMinor : 0) - (e.ReversedOn == date ? e.AmountMinor : 0)) }).ToArrayAsync(ct);
        var payments = flows.Where(f => f.Kind is EntryKind.Collection or EntryKind.Cheque).ToArray();
        long Received(MoneyAccount account) => payments.Where(x => x.Account == account).Sum(x => x.Value);
        var due = cash ? await Entries.Where(e => e.State == EntryState.Pending && e.Kind == EntryKind.Payable && e.Due <= today.AddDays(30))
            .SumAsync(e => e.AmountMinor, ct) : 0;
        var closed = cash ? await db.Set<DayClose>().AsNoTracking().SingleOrDefaultAsync(x => x.Date == date, ct) : null;
        var expected = cash ? await store.BalanceAsync(date, ct) : null;
        var counted = closed == null ? null : new Balances(closed.CountedCashMinor, closed.CountedGCashMinor, closed.CountedBankMinor);
        return new(currency, date, day?.Jobs ?? 0, day?.Sales ?? 0, day?.Internal ?? 0, day?.Contribution ?? 0, owed?.Balance ?? 0,
            owed?.Late ?? 0, owed?.Pending ?? 0, payments.Sum(x => x.Value),
            flows.Where(x => x.Kind is EntryKind.Expense or EntryKind.Payable).Sum(x => x.Value), due,
            expected, counted, counted == null ? null : counted - expected!, cash ? await store.ClosedThroughAsync(ct) : null,
            closed?.Explanation, new(Received(MoneyAccount.Cash), Received(MoneyAccount.GCash), Received(MoneyAccount.Bank)),
            flows.Where(x => x.Kind == EntryKind.Funding).Sum(x => x.Value));
    }
}
