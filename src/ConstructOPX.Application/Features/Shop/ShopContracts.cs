using ConstructOPX.Application.Common;
using ConstructOPX.Domain.Features.Shop;
using ConstructOPX.Domain.Features.Workforce;

namespace ConstructOPX.Application.Features.Shop;

public sealed record NewJob(Guid ClientRequestId, JobDetails Job, MoneyAccount? PaidInto = null, string? PaymentReference = null);
public sealed record ChangeJob(Guid ClientRequestId, Guid Id, int Version, JobStage Stage, string? Reason);
public sealed record BillJobs(Guid ClientRequestId, Guid[] Jobs);
public sealed record Allocation(Guid JobId, long AmountMinor);
public sealed record TakePayment(Guid ClientRequestId, EntryDetails Payment, Allocation[] Shares);
public sealed record RecordEntry(Guid ClientRequestId, EntryDetails Entry, int Occurrences = 1);
public sealed record ResolveEntry(Guid ClientRequestId, Guid Id, int Version, EntryState State, DateOnly Date, string? Reason);
public sealed record CloseDay(Guid ClientRequestId, DateOnly Date, Balances Expected, Balances Counted, string? Explanation);
public sealed record GiveStock(Guid ClientRequestId, Guid WorkerId, Guid ItemId, decimal Quantity, string Department,
    DateOnly Date, DateOnly? Due = null, string? JobNumber = null);
public sealed record ReturnStock(Guid ClientRequestId, Guid Id, int Version, decimal Quantity, string Inspection, DateOnly Date);
public sealed record Saved(Guid Id);
public sealed record PartyOption(Guid Id, string Name, bool Loan = false, bool CanChargeJob = false);
public sealed record RegisterQuery(string? Search, bool Open, DateOnly? From, DateOnly? To, PageRequest Page);
public sealed record JobRow(Guid Id, int Version, string Number, string Department, string Customer, string Description,
    JobKind Kind, JobStage Stage, DateOnly Date, DateOnly? Due, DateOnly? Promised, string? Reference, string? Statement,
    string? Address, string? Tin, string? Notes, decimal Quantity, string Unit, long UnitPriceMinor, long DiscountMinor, long CommissionMinor,
    long LaborMinor, long MaterialsMinor, long IssuedMinor, long AmountMinor, long PaidMinor, long PendingMinor, long OutstandingMinor,
    long? ContributionMinor, TaxBasis Tax, long VatMinor, string Currency, string? VoidReason);
public sealed record EntryRow(Guid Id, int Version, EntryKind Kind, EntryState State, DateOnly Date, DateOnly? Due,
    DateOnly? PostedOn, DateOnly? ReversedOn, string Description, MoneyAccount Account, MoneyAccount? Destination, long AmountMinor,
    string? Department, string? Reference, string? Payee, string? Tin, string? Address, TaxBasis Tax, long VatMinor, string Currency, string? Reason);
public sealed record SupplyRow(Guid Id, int Version, string Employee, string Item, string Unit, string Department, DateOnly Date,
    DateOnly? Due, DateOnly? ReturnedOn, decimal Quantity, decimal Outstanding, bool Loan, string? Inspection, string? JobNumber);
public sealed record DepartmentSales(string Department, int Jobs, long SalesMinor, long InternalMinor, long DirectCostMinor, long ContributionMinor, Balances Collections);
public sealed record Receivable(string Customer, string? Tin, long BalanceMinor, long PendingMinor, long OverdueMinor);
public sealed record BillingStatement(string Company, string Number, DateOnly Date, JobRow[] Jobs, long TotalMinor, long PaidMinor, long BalanceMinor, string BalanceInWords);
public sealed record ShopSummary(string Currency, DateOnly Date, int Jobs, long SalesMinor, long InternalMinor, long ContributionMinor,
    long OutstandingMinor, long OverdueMinor, long PendingMinor, long CollectionsMinor, long ExpensesMinor, long DueMinor,
    Balances? Expected, Balances? Counted, Balances? Variance, DateOnly? ClosedThrough, string? Explanation, Balances Collections, long FundingMinor)
{
    public long NetMinor => checked(CollectionsMinor - ExpensesMinor);
}
public interface IShopRepository
{
    Task<OperationReceipt?> ReceiptAsync(Guid key, CancellationToken ct);
    Task<Dictionary<Guid, ShopJob>> JobsAsync(Guid[] ids, CancellationToken ct);
    Task<ShopJob?> ByNumberAsync(string number, CancellationToken ct);
    Task<AccountEntry?> EntryAsync(Guid id, CancellationToken ct);
    Task<StockIssue?> IssueAsync(Guid id, CancellationToken ct);
    Task<Worker?> WorkerAsync(Guid id, CancellationToken ct);
    Task<DateOnly?> ClosedThroughAsync(CancellationToken ct);
    Task<bool> HasOpeningAsync(MoneyAccount account, CancellationToken ct);
    Task<Balances> BalanceAsync(DateOnly date, CancellationToken ct);
    void Add(ShopJob job);
    void Add(AccountEntry entry);
    void Add(OperationReceipt receipt);
    void Add(DayClose close);
    void Add(StockIssue issue);
}

public interface IShopReader
{
    Task<PagedResult<JobRow>> JobsAsync(RegisterQuery query, CancellationToken ct);
    Task<PagedResult<EntryRow>> EntriesAsync(RegisterQuery query, bool collectionsOnly, CancellationToken ct);
    Task<PagedResult<SupplyRow>> IssuesAsync(RegisterQuery query, CancellationToken ct);
    Task<PagedResult<PartyOption>> EmployeesAsync(string? search, PageRequest page, CancellationToken ct);
    Task<PagedResult<PartyOption>> ItemsAsync(string? search, PageRequest page, CancellationToken ct);
    Task<PagedResult<Receivable>> ReceivablesAsync(DateOnly today, PageRequest page, CancellationToken ct);
    Task<PagedResult<DepartmentSales>> DepartmentsAsync(DateOnly date, PageRequest page, CancellationToken ct);
    Task<BillingStatement> StatementAsync(Guid job, string company, CancellationToken ct);
    Task<ShopSummary> SummaryAsync(DateOnly date, DateOnly today, string currency, bool shop, bool cash, CancellationToken ct);
}
