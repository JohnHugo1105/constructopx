using ConstructOPX.Domain.Common;

namespace ConstructOPX.Domain.Features.Shop;

public enum MoneyAccount { Cash, GCash, Bank }
public enum EntryKind { Opening, Collection, Cheque, Expense, Payable, Transfer, Funding }
public enum EntryState { Pending, Posted, Returned, Void }

public sealed record EntryDetails(EntryKind Kind, DateOnly Date, long AmountMinor, string Description, MoneyAccount Account,
    MoneyAccount? Destination = null, string? Department = null, string? Reference = null, DateOnly? Due = null,
    string? Payee = null, string? Tin = null, string? Address = null, TaxBasis Tax = TaxBasis.Unclassified);

public sealed class AccountEntry : AggregateRoot
{
    private AccountEntry() { }
    public EntryKind Kind { get; private set; }
    public EntryState State { get; private set; }
    public DateOnly Date { get; private set; }
    public DateOnly? Due { get; private set; }
    public DateOnly? PostedOn { get; private set; }
    public DateOnly? ReversedOn { get; private set; }
    public string? Reason { get; private set; }
    public string Description { get; private set; } = "";
    public string? Reference { get; private set; }
    public string? Payee { get; private set; }
    public string? Tin { get; private set; }
    public string? Address { get; private set; }
    public string? Department { get; private set; }
    public string Currency { get; private set; } = "";
    public MoneyAccount Account { get; private set; }
    public MoneyAccount? Destination { get; private set; }
    public long AmountMinor { get; private set; }
    public TaxBasis Tax { get; private set; }
    public long VatMinor { get; private set; }
    private readonly List<PaymentShare> _shares = [];
    public IReadOnlyList<PaymentShare> Shares => _shares;

    public static AccountEntry Record(Guid tenant, EntryDetails input, int rate, string currency, DateOnly today, DateTimeOffset now)
    {
        ShopRules.Date(input.Date, today);
        if (!Enum.IsDefined(input.Account) || !Enum.IsDefined(input.Kind) || !Enum.IsDefined(input.Tax))
            throw new DomainRuleException("Choose an account and type.");
        var transfer = input.Kind == EntryKind.Transfer;
        if (transfer != input.Destination.HasValue || input.Destination == input.Account ||
            (input.Destination is { } target && !Enum.IsDefined(target)))
            throw new DomainRuleException("Choose two different accounts for a transfer.");
        var pending = input.Kind is EntryKind.Cheque or EntryKind.Payable;
        if (pending && (input.Due == null || input.Due.Value.Year < 2000))
            throw new DomainRuleException("Enter the cheque or payment due date.");
        if (input.Kind == EntryKind.Cheque && (string.IsNullOrWhiteSpace(input.Reference) || input.Account != MoneyAccount.Bank))
            throw new DomainRuleException("Enter the cheque reference and use the bank account.");
        var expense = input.Kind is EntryKind.Expense or EntryKind.Payable;
        if (!expense && input.Tax != TaxBasis.Unclassified) throw new DomainRuleException("Record sales tax on the job.");
        var entry = new AccountEntry
        {
            Kind = input.Kind, AmountMinor = ShopRules.Amount(input.AmountMinor), Currency = currency, Date = input.Date,
            Due = pending ? input.Due : null, PostedOn = pending ? null : input.Date, State = pending ? EntryState.Pending : EntryState.Posted,
            Account = input.Account, Destination = input.Destination, Tax = input.Tax, VatMinor = ShopRules.Vat(input.AmountMinor, input.Tax, rate),
            Department = expense ? ShopRules.Department(input.Department) : null,
            Description = Guard.RequiredText(input.Description, "description", "the details", 200),
            Reference = Guard.OptionalText(input.Reference, "reference", "the payment reference", 80),
            Payee = Guard.OptionalText(input.Payee, "payee", "the name", 120),
            Tin = Guard.OptionalText(input.Tin, "tin", "the tax number", 30),
            Address = Guard.OptionalText(input.Address, "address", "the address", 250)
        };
        entry.Initialize(Guid.NewGuid(), tenant, now);
        return entry;
    }

    public void Apply(IReadOnlyList<(ShopJob Job, long Amount)> payments, DateTimeOffset now)
    {
        if (Kind is not (EntryKind.Collection or EntryKind.Cheque) || _shares.Count != 0 || payments.Count is < 1 or > 100 ||
            payments.Select(p => p.Job.Id).Distinct().Count() != payments.Count || payments.Sum(p => ShopRules.Amount(p.Amount)) != AmountMinor)
            throw new DomainRuleException("Check the payment and the amount for each job.");
        var first = payments[0].Job;
        foreach (var (job, amount) in payments)
        {
            if (job.TenantId != TenantId || job.Date > Date || job.Currency != Currency || job.Customer != first.Customer || job.Tin != first.Tin)
                throw new DomainRuleException("Choose jobs for the same customer and a payment date on or after the work.");
            job.Allocate(Kind == EntryKind.Collection ? amount : 0, Kind == EntryKind.Cheque ? amount : 0, now);
            _shares.Add(new PaymentShare(TenantId, Id, job.Id, amount));
        }
        Payee = first.Customer;
    }

    public void Resolve(EntryState target, DateOnly date, DateOnly today, string? reason, IReadOnlyDictionary<Guid, ShopJob> jobs, DateTimeOffset now)
    {
        ShopRules.Date(date, today);
        if (date < (PostedOn ?? Date) || State is EntryState.Returned or EntryState.Void)
            throw new DomainRuleException("Check the date and current payment status.");
        if (target == EntryState.Posted)
        {
            if (State != EntryState.Pending || (Kind == EntryKind.Cheque && date < Due))
                throw new DomainRuleException("Only a pending payment can be settled. Check the cheque date.");
            PostedOn = date;
        }
        else
        {
            if (target != EntryState.Void && !(target == EntryState.Returned && Kind == EntryKind.Cheque))
                throw new DomainRuleException("Choose a valid correction.");
            Reason = Guard.RequiredText(reason, "reason", "a reason", 300);
            ReversedOn = date;
        }
        foreach (var share in _shares)
        {
            var amount = share.AmountMinor;
            jobs[share.JobId].Allocate(target == EntryState.Posted ? amount : State == EntryState.Posted ? -amount : 0,
                State == EntryState.Pending ? -amount : 0, now);
        }
        State = target;
        Touch(now);
    }
}

public sealed class PaymentShare
{
    private PaymentShare() { }
    internal PaymentShare(Guid tenant, Guid entry, Guid job, long amount)
    {
        TenantId = tenant;
        EntryId = entry;
        JobId = job;
        AmountMinor = amount;
    }
    public Guid TenantId { get; private set; }
    public Guid EntryId { get; private set; }
    public Guid JobId { get; private set; }
    public long AmountMinor { get; private set; }
}
