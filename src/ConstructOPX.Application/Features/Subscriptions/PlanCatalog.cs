using System.Security.Cryptography;
using System.Text;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Application.Features.Subscriptions;

public sealed record ModulePrice(string Code, string Name, string Description, long? MonthlyMinor, bool Included, string? UnavailableReason = null);
public sealed record PlanQuote(string[] Modules, int Months, long TotalMinor, long SavingsMinor, string? Bundle,
    string Breakdown, string QuoteKey, string Currency = "PHP");
public sealed record PlanSelection(string[]? Modules, int Months, string? QuoteKey = null, string? ClientRequestId = null);
public sealed record Bundle(string Name, Module Selection, long MonthlyMinor);

/// <summary>Only one bundle can apply. An exact subset of the customer's choices can qualify. Never add unwanted products.</summary>
public sealed class PlanCatalog(IReadOnlyDictionary<Module, long> prices, IReadOnlyList<Bundle> bundles, string? instructions)
{
    public string? Instructions => instructions;
    public static string[] Codes(Module set) => Modules.Choices.Where(x => set.HasFlag(x)).Select(x => x.ToString()).ToArray();
    public static Module Parse(IEnumerable<string>? names)
    {
        var result = Module.None;
        foreach (var name in names ?? [])
        {
            if (!Enum.TryParse<Module>(name, out var module) || !Modules.Choices.Contains(module) || module.ToString() != name)
                throw new ValidationFailedException("modules", "Choose from the listed features.");
            result |= module;
        }
        return result;
    }

    public ModulePrice[] List(Module included) => Modules.Choices.Select(module =>
    {
        var (name, detail) = module switch
        {
            Module.Purchasing => ("Purchasing", "Purchase orders and deliveries"),
            Module.Stock => ("Stock and tools", "Warehouse, supplies and employee loans"),
            Module.Payroll => ("Payroll and time clock", "Pay runs, deductions, clock devices and scans"),
            Module.Billing => ("Client billing", "Progress bills, retention and collections"),
            Module.Subcontracts => ("Subcontracts", "Awards, claims and payments"),
            Module.Planning => ("Progress and schedule", "Earned value and activity planning"),
            Module.Shop => ("Shop operations", "Jobs, customer statements and collections"),
            Module.Cash => ("Cash and funding", "Expenses, accounts, closing and payables"),
            _ => throw new ArgumentOutOfRangeException()
        };
        long? rate = prices.TryGetValue(module, out var value) && Valid(value) ? value : null;
        return new ModulePrice(module.ToString(), name, detail, rate, included.HasFlag(module));
    }).ToArray();

    public static bool Valid(long price) => price is > 0 and <= 100_000_000;
    public PlanQuote Quote(Module included, PlanSelection request)
    {
        var selected = Parse(request.Modules) & ~included;
        if (request.Months is not (1 or 3 or 12) || selected == Module.None)
            throw new ValidationFailedException("modules", "Choose at least one extra feature and a billing period.");
        var items = List(included).Where(item => Codes(selected).Contains(item.Code)).ToArray();
        if (items.Any(x => x.MonthlyMinor == null))
            throw new DomainRuleException("A price is unavailable. Ask the service operator for a rate.");
        long Sum(Module omit) => items.Where(x => !Codes(omit).Contains(x.Code)).Sum(x => x.MonthlyMinor!.Value);
        var list = Sum(Module.None);
        var best = bundles.Where(x => x.Selection != Module.None && selected.HasFlag(x.Selection) && Valid(x.MonthlyMinor))
            .Select(x => (Offer: x, Price: x.MonthlyMinor + Sum(x.Selection)))
            .Where(x => x.Price < list).OrderBy(x => x.Price).ThenBy(x => x.Offer.Name, StringComparer.Ordinal).FirstOrDefault();
        var monthly = best.Offer == null ? list : best.Price;
        var total = checked(monthly * request.Months);
        var lines = items.Select(x => FormattableString.Invariant($"{x.Name} PHP {x.MonthlyMinor!.Value / 100m:0.00}")).ToList();
        if (best.Offer != null) lines.Add(FormattableString.Invariant($"{best.Offer.Name} saving PHP {(list - monthly) / 100m:0.00}"));
        var breakdown = string.Join(" · ", lines);
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{(int)selected}|{request.Months}|{total}|{breakdown}")));
        return new(Codes(selected), request.Months, total, (list - monthly) * request.Months, best.Offer?.Name, breakdown, key);
    }
}
