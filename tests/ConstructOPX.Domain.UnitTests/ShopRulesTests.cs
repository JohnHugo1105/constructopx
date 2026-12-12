using ConstructOPX.Application.Features.Shop;
using ConstructOPX.Application.Features.Subscriptions;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Domain.UnitTests;

public sealed class ShopRulesTests
{
    [Fact]
    public void Only_extra_features_are_billed_once_at_the_best_applicable_price()
    {
        var catalog = new PlanCatalog(new Dictionary<Module, long> { [Module.Shop] = 14900, [Module.Cash] = 9900 },
            [new("Combined", Module.Shop | Module.Cash, 21900)], "Contact operator");
        var quote = catalog.Quote(Modules.Legacy, new(["Stock", "Cash", "Shop", "Shop"], 3));
        Assert.Equal(65700, quote.TotalMinor);
        Assert.Equal(8700, quote.SavingsMinor);
        Assert.Equal(["Shop", "Cash"], quote.Modules);
        Assert.Equal(14900, catalog.Quote(Module.Cash, new(["Shop", "Cash"], 1)).TotalMinor);
        Assert.Throws<DomainRuleException>(() => catalog.Quote(Module.None, new(["Payroll"], 1)));
        Assert.Throws<ValidationFailedException>(() => catalog.Quote(Module.None, new(["Shop"], 0)));
        Assert.Throws<ValidationFailedException>(() => catalog.Quote(Module.None, new(["128"], 1)));
    }

    [Fact]
    public void Terms_are_tenant_bound_and_end_without_any_charge_or_loss_of_included_rights()
    {
        var now = DateTimeOffset.Parse("2026-01-31T04:00:00Z");
        var company = Organization.Create(Guid.NewGuid(), "Test", now, Modules.Legacy);
        SubscriptionOrder Order(Guid tenant) => SubscriptionOrder.Request(tenant, Module.Shop, "Shop", 1, 14900, "v1", "key", now);
        var order = Order(company.Id);
        Assert.Throws<DomainRuleException>(() => company.ApplyPayment(Order(Guid.NewGuid()), 14900, "R-1", now));
        Assert.Throws<DomainRuleException>(() => company.ApplyPayment(order, 1, "R-1", now));
        Assert.Equal(Modules.Legacy, company.ActiveModules(now));
        company.ApplyPayment(order, 14900, "R-1", now);
        Assert.Equal(Modules.Legacy | Module.Shop, company.ActiveModules(now));
        Assert.Equal(Modules.Legacy, company.ActiveModules(now.AddMonths(1)));
        Assert.Throws<DomainRuleException>(() => company.ApplyPayment(order, 14900, "R-1", now));
    }

    [Fact]
    public void Confirmation_and_active_terms_protect_the_operating_currency()
    {
        var now = DateTimeOffset.UtcNow;
        var company = Organization.Create(Guid.NewGuid(), "Sample", now);
        void Change(string code) => company.UpdateSettings("Sample", code, 1200, "Asia/Manila", 8, 12500, VarianceBasis.IncludingVat, now);
        var order = SubscriptionOrder.Request(company.Id, Module.Cash, "Cash", 1, 100, "quote", "key", now);
        Change("USD");
        Assert.Throws<DomainRuleException>(() => company.ApplyPayment(order, 100, "Receipt", now));
        Assert.Null(order.Receipt);
        Change("PHP");
        company.ApplyPayment(order, 100, "Receipt", now);
        Assert.Throws<ValidationFailedException>(() => Change("USD"));
        Assert.Equal("PHP", company.CurrencyCode);
    }

    [Fact]
    public void Statement_text_uses_the_remaining_pesos_and_centavos() =>
        Assert.Equal("six thousand two hundred sixty-two pesos and 05/100", PesoWords.Format(626205));
}
