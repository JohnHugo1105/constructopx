using ConstructOPX.Domain.Common;

namespace ConstructOPX.Domain.Features.Subscriptions;

[Flags]
public enum Module
{
    None = 0, Purchasing = 1, Stock = 2, Payroll = 4, Billing = 8, Subcontracts = 16, Planning = 32,
    Shop = 64, Cash = 128
}

public static class Modules
{
    public const Module Legacy = Module.Purchasing | Module.Stock | Module.Payroll | Module.Billing | Module.Subcontracts | Module.Planning;
    public const Module All = Legacy | Module.Shop | Module.Cash;
    public static readonly Module[] Choices = Enum.GetValues<Module>().Where(x => x != Module.None).ToArray();
    public static Module Active(Module included, Module paid, DateTimeOffset? end, DateTimeOffset now) =>
        included | (end > now ? paid : Module.None);
}

/// <summary>An accepted price is immutable. Only a trusted deployment operator can record the receipt.</summary>
public sealed class SubscriptionOrder : AggregateRoot
{
    private SubscriptionOrder() { }
    public Module Selection { get; private set; }
    public string Breakdown { get; private set; } = "";
    public string RequestKey { get; private set; } = "";
    public string QuoteKey { get; private set; } = "";
    public int Months { get; private set; }
    public long TotalMinor { get; private set; }
    public string? Receipt { get; private set; }
    public DateTimeOffset? StartsAtUtc { get; private set; }
    public DateTimeOffset? EndsAtUtc { get; private set; }
    public bool Cancelled { get; private set; }
    public static SubscriptionOrder Request(Guid tenant, Module selection, string breakdown, int months, long total,
        string quoteKey, string? requestKey, DateTimeOffset now)
    {
        if (selection == Module.None || (selection & ~Modules.All) != 0 || months is not (1 or 3 or 12) || total <= 0)
            throw new DomainRuleException("Choose a valid paid plan.");
        var order = new SubscriptionOrder
        {
            Selection = selection, Breakdown = Guard.RequiredText(breakdown, "breakdown", "the quote", 1400),
            Months = months, TotalMinor = total, QuoteKey = quoteKey,
            RequestKey = Guard.RequiredText(requestKey, "clientRequestId", "a request reference", 80)
        };
        order.Initialize(Guid.NewGuid(), tenant, now);
        return order;
    }

    public void Cancel(int version, DateTimeOffset now)
    {
        if (version != Version) throw new ConcurrencyConflictException();
        if (Receipt != null || Cancelled) throw new DomainRuleException("Only a pending request can be cancelled.");
        Cancelled = true;
        Touch(now);
    }

    public void Confirm(long receivedMinor, string reference, DateTimeOffset start, DateTimeOffset now)
    {
        if (Cancelled || Receipt != null || receivedMinor != TotalMinor)
            throw new DomainRuleException("Check the payment amount and the pending request.");
        Receipt = Guard.Normalize(Guard.RequiredText(reference, "reference", "the verified payment reference", 100));
        StartsAtUtc = start;
        EndsAtUtc = start.AddMonths(Months);
        Touch(now);
    }
}
