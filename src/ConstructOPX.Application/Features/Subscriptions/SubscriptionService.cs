using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Application.Features.Subscriptions;

public interface ISubscriptionRepository
{
    Task<SubscriptionOrder?> GetAsync(Guid id, CancellationToken ct);
    Task<SubscriptionOrder?> RequestAsync(string key, CancellationToken ct);
    Task<SubscriptionOrder?> PendingAsync(CancellationToken ct);
    Task<SubscriptionOrder?> LastPaidAsync(CancellationToken ct);
    void Add(SubscriptionOrder order);
}

public sealed record OrderView(Guid Id, int Version, string[] Modules, int Months, long TotalMinor, string Breakdown,
    DateTimeOffset? StartsAtUtc, DateTimeOffset? EndsAtUtc, string Currency = "PHP")
{
    public static OrderView? From(SubscriptionOrder? order) => order == null ? null :
        new(order.Id, order.Version, PlanCatalog.Codes(order.Selection), order.Months, order.TotalMinor,
            order.Breakdown, order.StartsAtUtc, order.EndsAtUtc);
}

public sealed record PlanView(ModulePrice[] Features, string[] Active, OrderView? Pending, OrderView? Latest, string? Instructions);

public sealed class SubscriptionService(PlanCatalog catalog, ISubscriptionRepository orders, IOrganizationRepository companies,
    ICurrentUser user, IClock clock, IAuditTrail audit, IUnitOfWork work)
{
    public async Task<PlanView> ViewAsync(CancellationToken ct)
    {
        var company = await companies.GetCurrentAsync(ct);
        var features = catalog.List(company.IncludedModules).Select(f => company.Supports(PlanCatalog.Parse([f.Code]))
            ? f : f with { MonthlyMinor = null, UnavailableReason = "Requires PHP company accounts" }).ToArray();
        return new(features, PlanCatalog.Codes(company.ActiveModules(clock.UtcNow)),
            OrderView.From(await orders.PendingAsync(ct)), OrderView.From(await orders.LastPaidAsync(ct)), catalog.Instructions);
    }

    public async Task<PlanQuote> QuoteAsync(PlanSelection request, CancellationToken ct)
    {
        var company = await companies.GetCurrentAsync(ct);
        company.EnsureSupported(PlanCatalog.Parse(request.Modules));
        return catalog.Quote(company.IncludedModules, request);
    }

    public Task<OrderView> RequestAsync(PlanSelection request, CancellationToken token) => work.ExecuteSerializableAsync(async ct =>
    {
        var key = Guard.RequiredText(request.ClientRequestId, "clientRequestId", "the request reference", 80);
        if (await orders.RequestAsync(key, ct) is { } old)
        {
            if (old.QuoteKey != request.QuoteKey || old.Cancelled || old.Months != request.Months || old.Selection != PlanCatalog.Parse(request.Modules))
                throw new DomainRuleException("That request has changed. Reload your plan.");
            return OrderView.From(old)!;
        }
        var company = await companies.GetCurrentAsync(ct);
        company.EnsureSupported(PlanCatalog.Parse(request.Modules));
        var quote = catalog.Quote(company.IncludedModules, request);
        if (quote.QuoteKey != request.QuoteKey) throw new ConcurrencyConflictException();
        if (string.IsNullOrWhiteSpace(catalog.Instructions)) throw new DomainRuleException("Ask the operator to set up manual payments.");
        if (await orders.PendingAsync(ct) != null) throw new DomainRuleException("Cancel or settle your pending request first.");
        var selection = PlanCatalog.Parse(quote.Modules);
        if (company.PaidThroughUtc > clock.UtcNow && selection != company.PaidModules)
            throw new DomainRuleException("Your current term is still active. Renew the same features now or choose different features after it ends.");
        var order = SubscriptionOrder.Request(user.TenantId, selection, quote.Breakdown, quote.Months, quote.TotalMinor, quote.QuoteKey, key, clock.UtcNow);
        company.NoteSubscriptionRequest(selection, clock.UtcNow);
        orders.Add(order);
        audit.Record("Plan.Requested", nameof(SubscriptionOrder), order.Id, "Requested a manual subscription payment.");
        await work.SaveChangesAsync(ct);
        return OrderView.From(order)!;
    }, token);

    public async Task CancelAsync(Guid id, int version, CancellationToken ct)
    {
        var order = await orders.GetAsync(id, ct) ?? throw new NotFoundException("that request");
        order.Cancel(version, clock.UtcNow);
        audit.Record("Plan.Cancelled", nameof(SubscriptionOrder), id, "Cancelled a pending request.");
        await work.SaveChangesAsync(ct);
    }

    // Only registered as a console command. No browser or tenant administrator can grant a paid term.
    public Task<Guid> ConfirmAsync(Guid id, long paidMinor, string receipt, CancellationToken token) =>
        work.ExecuteSerializableAsync(async ct =>
        {
            var order = await orders.GetAsync(id, ct) ?? throw new NotFoundException("that request");
            if (order.Receipt == Guard.Normalize(receipt.Trim()) && order.TotalMinor == paidMinor) return order.Id;
            var company = await companies.GetCurrentAsync(ct);
            company.ApplyPayment(order, paidMinor, receipt, clock.UtcNow);
            audit.RecordAs(user.TenantId, null, "subscription-operator", "Plan.Confirmed", nameof(SubscriptionOrder), id, "Confirmed a manual payment.");
            await work.SaveChangesAsync(ct);
            return id;
        }, token);
}
