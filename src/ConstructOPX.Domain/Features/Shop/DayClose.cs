using ConstructOPX.Domain.Common;

namespace ConstructOPX.Domain.Features.Shop;

public sealed record Balances(long CashMinor, long GCashMinor, long BankMinor)
{
    public static Balances operator -(Balances a, Balances b) =>
        new(checked(a.CashMinor - b.CashMinor), checked(a.GCashMinor - b.GCashMinor), checked(a.BankMinor - b.BankMinor));
}

public sealed class DayClose : AggregateRoot
{
    private DayClose() { }
    public DateOnly Date { get; private set; }
    public long CashMinor { get; private set; }
    public long GCashMinor { get; private set; }
    public long BankMinor { get; private set; }
    public long CountedCashMinor { get; private set; }
    public long CountedGCashMinor { get; private set; }
    public long CountedBankMinor { get; private set; }
    public string? Explanation { get; private set; }

    public static DayClose Close(Guid tenant, DateOnly date, Balances expected, Balances counted, string? explanation, DateTimeOffset now)
    {
        // A counted balance has the same ceiling as every other shop amount, so the variance can always be worked out and shown.
        if (counted.CashMinor is < 0 or > ShopRules.Maximum || counted.GCashMinor is < 0 or > ShopRules.Maximum ||
            counted.BankMinor is < 0 or > ShopRules.Maximum)
            throw new DomainRuleException("Enter the actual balance of each account, from zero to ₱999,999,999.99.");
        var close = new DayClose
        {
            Date = date, CashMinor = expected.CashMinor, GCashMinor = expected.GCashMinor, BankMinor = expected.BankMinor,
            CountedCashMinor = counted.CashMinor, CountedGCashMinor = counted.GCashMinor, CountedBankMinor = counted.BankMinor,
            Explanation = expected == counted ? Guard.OptionalText(explanation, "explanation", "the explanation", 300)
                : Guard.RequiredText(explanation, "explanation", "why the balances differ", 300)
        };
        close.Initialize(Guid.NewGuid(), tenant, now);
        return close;
    }
}

/// <summary>One receipt per tenant and user command, committed together with every effect including its audit entry.</summary>
public sealed class OperationReceipt
{
    private OperationReceipt() { }
    public OperationReceipt(Guid tenantId, Guid requestId, Guid userId, string fingerprint, Guid resultId)
    {
        TenantId = tenantId;
        RequestId = Guard.RequiredId(requestId, "clientRequestId", "a request reference");
        UserId = userId;
        Fingerprint = fingerprint;
        ResultId = resultId;
    }
    public Guid TenantId { get; private set; }
    public Guid RequestId { get; private set; }
    public Guid UserId { get; private set; }
    public string Fingerprint { get; private set; } = "";
    public Guid ResultId { get; private set; }
}
