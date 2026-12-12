using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;

namespace ConstructOPX.Domain.Features.Shop;

public enum JobStage { Received, InProgress, Ready, Released, Void }
public enum JobKind { Counter, Account, Internal }
public enum TaxBasis { Unclassified, Included, Exempt, ZeroRated }

public sealed record JobDetails(DateOnly Date, string Department, string Description, JobKind Kind, string? Customer,
    long UnitPriceMinor, decimal Quantity = 1, string? Unit = null, long DiscountMinor = 0, long CommissionMinor = 0,
    long LaborMinor = 0, long MaterialsMinor = 0, string? Reference = null, Guid? ProjectId = null, DateOnly? Due = null,
    DateOnly? Promised = null, string? Address = null, string? Tin = null, TaxBasis Tax = TaxBasis.Unclassified,
    bool Completed = false, string? Notes = null);

public sealed class ShopJob : AggregateRoot
{
    private ShopJob() { }
    public string Number { get; private set; } = "";
    public DateOnly Date { get; private set; }
    public string Department { get; private set; } = "";
    public string Description { get; private set; } = "";
    public string Customer { get; private set; } = "";
    public string? Address { get; private set; }
    public string? Tin { get; private set; }
    public string? Reference { get; private set; }
    public string? Notes { get; private set; }
    public DateOnly? Due { get; private set; }
    public DateOnly? Promised { get; private set; }
    public Guid? ProjectId { get; private set; }
    public JobKind Kind { get; private set; }
    public JobStage Stage { get; private set; }
    public string? Statement { get; private set; }
    public DateOnly? BilledOn { get; private set; }
    public string? VoidReason { get; private set; }
    public decimal Quantity { get; private set; }
    public string Unit { get; private set; } = "";
    public long UnitPriceMinor { get; private set; }
    public long DiscountMinor { get; private set; }
    public long CommissionMinor { get; private set; }
    public long LaborMinor { get; private set; }
    public long MaterialsMinor { get; private set; }
    public long IssuedMinor { get; private set; }
    public long AmountMinor { get; private set; }
    public TaxBasis Tax { get; private set; }
    public long VatMinor { get; private set; }
    public long PaidMinor { get; private set; }
    public long PendingMinor { get; private set; }
    public string Currency { get; private set; } = "";

    public static ShopJob Open(Guid tenant, string number, JobDetails input, string currency, int vatRate, DateOnly today, DateTimeOffset now)
    {
        if (!Enum.IsDefined(input.Kind) || !Enum.IsDefined(input.Tax)) throw new DomainRuleException("Choose the type of work and tax treatment.");
        ShopRules.Date(input.Date, today);
        if (input.Promised < input.Date || input.Due < input.Date) throw new DomainRuleException("The due and delivery dates cannot precede the job.");
        var internalWork = input.Kind == JobKind.Internal;
        if (!internalWork && input.ProjectId != null) throw new DomainRuleException("Only internal work can charge a project.");
        if (internalWork && (input.CommissionMinor != 0 || input.DiscountMinor != 0 || input.Tax != TaxBasis.Unclassified))
            throw new DomainRuleException("Record only the internal allocation and its direct costs.");
        var quantity = Guard.PositiveQuantity(input.Quantity, "quantity");
        var unitPrice = ShopRules.Amount(input.UnitPriceMinor);
        var gross = quantity * unitPrice;
        if (gross > ShopRules.Maximum) throw new DomainRuleException("The job amount is too large.");
        var discount = ShopRules.Amount(input.DiscountMinor, true);
        var amount = ShopRules.Amount(LineAmounts.RoundToMinor(gross) - discount);
        var job = new ShopJob
        {
            Number = number, Date = input.Date, Kind = input.Kind, Currency = currency,
            Stage = input.Completed ? JobStage.Released : JobStage.Received,
            Department = ShopRules.Department(input.Department),
            Description = Guard.RequiredText(input.Description, "description", "the job description", 180),
            Customer = string.IsNullOrWhiteSpace(input.Customer) && input.Kind == JobKind.Counter ? "Walk-in" :
                Guard.RequiredText(input.Customer, "customer", internalWork ? "the department or equipment" : "the customer", 120),
            Address = Guard.OptionalText(input.Address, "address", "the address", 250),
            Tin = Guard.OptionalText(input.Tin, "tin", "the tax number", 30),
            Reference = Guard.OptionalText(input.Reference, "reference", "the receipt or invoice number", 60),
            Notes = Guard.OptionalText(input.Notes, "notes", "the notes", 300),
            Quantity = quantity, Unit = Guard.OptionalText(input.Unit, "unit", "the unit", 20) ?? "job",
            UnitPriceMinor = unitPrice, DiscountMinor = discount, AmountMinor = amount,
            LaborMinor = ShopRules.Amount(input.LaborMinor, true), MaterialsMinor = ShopRules.Amount(input.MaterialsMinor, true),
            CommissionMinor = ShopRules.Amount(input.CommissionMinor, true), Due = input.Due, Promised = input.Promised, ProjectId = input.ProjectId,
            Tax = input.Tax, VatMinor = ShopRules.Vat(amount, input.Tax, vatRate)
        };
        job.Initialize(Guid.NewGuid(), tenant, now);
        return job;
    }

    public void Advance(JobStage next, DateTimeOffset now)
    {
        if (Stage >= JobStage.Released || (int)next != (int)Stage + 1)
            throw new DomainRuleException("Check the current job stage before continuing.");
        Stage = next;
        Touch(now);
    }

    public void Void(string? reason, DateTimeOffset now)
    {
        if (Stage == JobStage.Void || PaidMinor != 0 || PendingMinor != 0 || IssuedMinor != 0 || Statement != null)
            throw new DomainRuleException("Reverse payments, supplies and billing before voiding this job.");
        VoidReason = Guard.RequiredText(reason, "reason", "why this job is void", 300);
        Stage = JobStage.Void;
        Touch(now);
    }

    public void Bill(string number, DateOnly date, DateTimeOffset now)
    {
        if (Statement != null || Kind != JobKind.Account || Stage == JobStage.Void || PaidMinor == AmountMinor)
            throw new DomainRuleException("Select unbilled customer jobs with a balance.");
        Statement = number;
        BilledOn = date;
        Touch(now);
    }

    public void Issue(long amount, DateTimeOffset now)
    {
        if (Stage == JobStage.Void || (Stage == JobStage.Released && amount > 0))
            throw new DomainRuleException("Choose an open job for the supplies.");
        IssuedMinor = ShopRules.Amount(checked(IssuedMinor + amount), true);
        Touch(now);
    }

    public void Allocate(long paid, long pending, DateTimeOffset now)
    {
        if (Stage == JobStage.Void || Kind == JobKind.Internal || PaidMinor + paid < 0 || PendingMinor + pending < 0 ||
            PaidMinor + paid + PendingMinor + pending > AmountMinor)
            throw new DomainRuleException("The payment exceeds the available customer balance. Check pending cheques.");
        PaidMinor += paid;
        PendingMinor += pending;
        Touch(now);
    }
}

public static class ShopRules
{
    public const long Maximum = 99_999_999_999;
    public static long Amount(long value, bool zero = false) => value <= Maximum && (zero ? value >= 0 : value > 0)
        ? value : throw new DomainRuleException("Check the amount. It must be within the allowed range.");
    public static void Date(DateOnly date, DateOnly today)
    {
        if (date.Year < 2000 || date > today) throw new DomainRuleException("Choose a date from 2000 through today.");
    }
    public static string Department(string? name) => Guard.RequiredText(name, "department", "the department", 80);
    public static long Vat(long amount, TaxBasis tax, int vatRate) => tax == TaxBasis.Included
        ? LineAmounts.FromBase(amount, VatTreatment.Inclusive, vatRate).VatMinor : 0;
}
