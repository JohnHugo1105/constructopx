using ConstructOPX.Application.Features.Shop;
using ConstructOPX.Domain.Features.Shop;
using ConstructOPX.Domain.Features.Workforce;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace ConstructOPX.Infrastructure.Features.Shop;

internal sealed class ShopRepository(ConstructOpxDbContext db) : IShopRepository
{
    public Task<OperationReceipt?> ReceiptAsync(Guid key, CancellationToken ct) =>
        db.Set<OperationReceipt>().SingleOrDefaultAsync(x => x.RequestId == key, ct);
    public Task<Dictionary<Guid, ShopJob>> JobsAsync(Guid[] ids, CancellationToken ct) =>
        db.Set<ShopJob>().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
    public Task<ShopJob?> ByNumberAsync(string number, CancellationToken ct) =>
        db.Set<ShopJob>().SingleOrDefaultAsync(x => x.Number == number, ct);
    public Task<AccountEntry?> EntryAsync(Guid id, CancellationToken ct) =>
        db.Set<AccountEntry>().Include(x => x.Shares).SingleOrDefaultAsync(x => x.Id == id, ct);
    public Task<StockIssue?> IssueAsync(Guid id, CancellationToken ct) =>
        db.Set<StockIssue>().SingleOrDefaultAsync(x => x.Id == id, ct);
    public Task<Worker?> WorkerAsync(Guid id, CancellationToken ct) =>
        db.Set<Worker>().AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
    public Task<DateOnly?> ClosedThroughAsync(CancellationToken ct) =>
        db.Set<DayClose>().MaxAsync(x => (DateOnly?)x.Date, ct);
    public Task<bool> HasOpeningAsync(MoneyAccount account, CancellationToken ct) =>
        db.Set<AccountEntry>().AnyAsync(x => x.Account == account && x.Kind == EntryKind.Opening && x.State == EntryState.Posted, ct);
    public void Add(ShopJob job) => db.Add(job);
    public void Add(AccountEntry entry) => db.Add(entry);
    public void Add(OperationReceipt receipt) => db.Add(receipt);
    public void Add(DayClose close) => db.Add(close);
    public void Add(StockIssue issue) => db.Add(issue);

    // A correction on a later day never rewrites yesterday's close. Each transfer contributes two opposite legs.
    public async Task<Balances> BalanceAsync(DateOnly date, CancellationToken ct)
    {
        var groups = await db.Set<AccountEntry>().Where(x => x.PostedOn <= date && (x.ReversedOn == null || x.ReversedOn > date))
            .GroupBy(x => new { x.Kind, x.Account, x.Destination })
            .Select(g => new { g.Key.Kind, g.Key.Account, g.Key.Destination, Amount = g.Sum(x => x.AmountMinor) }).ToListAsync(ct);
        long Value(MoneyAccount account) => groups.Sum(x => x.Destination == account ? x.Amount : x.Account != account ? 0L :
            x.Kind is EntryKind.Transfer or EntryKind.Expense or EntryKind.Payable ? -x.Amount : x.Amount);
        return new(Value(MoneyAccount.Cash), Value(MoneyAccount.GCash), Value(MoneyAccount.Bank));
    }
}
