using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Subscriptions;
using ConstructOPX.Domain.Features.Identity;
using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Api.Startup;

internal static class ManualSubscriptions
{
    public static PlanCatalog Catalog(IConfiguration settings)
    {
        var section = settings.GetSection("Subscriptions");
        var rates = new Dictionary<Module, long>();
        foreach (var module in Modules.Choices)
            if (long.TryParse(section[$"MonthlyMinor:{module}"], out var amount) && PlanCatalog.Valid(amount)) rates.Add(module, amount);
        var bundles = new List<Bundle>();
        foreach (var item in section.GetSection("Bundles").GetChildren())
        {
            if (item["Name"] is not { Length: > 0 and <= 60 } name || !long.TryParse(item["MonthlyMinor"], out var price) || !PlanCatalog.Valid(price))
                continue;
            bundles.Add(new(name, PlanCatalog.Parse(item.GetSection("Modules").Get<string[]>()), price));
        }
        return new(rates, bundles, section["Instructions"]);
    }

    // There is deliberately no HTTP listener in this mode. Supply the bank receipt through stdin to keep it out of process lists.
    public static async Task ConfirmAsync(WebApplication app, string[] args)
    {
        using var scope = app.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<SubscriptionService>();
        if (args.Length != 4 || !Guid.TryParse(args[2], out var id) || !long.TryParse(args[3], out var amount))
            throw new InvalidOperationException("Use confirm-plan <tenant> <order> <centavos> and provide the verified reference on standard input.");
        var result = await service.ConfirmAsync(id, amount, Console.ReadLine() ?? "", CancellationToken.None);
        Console.WriteLine($"Payment confirmed for order {result}.");
    }

    public sealed class Operator(Guid tenant) : ICurrentUser
    {
        public Guid TenantId { get; } = tenant != Guid.Empty ? tenant : throw new ArgumentException("A company is required.");
        public Guid UserId => Guid.Empty;
        public bool IsAuthenticated => false;
        public string UserName => "subscription-operator";
        public string DisplayName => "Subscription operator";
        public AccessRole Roles => AccessRole.None;
        public string? CorrelationId => null;
    }
}
