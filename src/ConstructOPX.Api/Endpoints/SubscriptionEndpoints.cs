using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Subscriptions;

namespace ConstructOPX.Api.Endpoints;

public sealed class SubscriptionEndpoints : IEndpointModule
{
    public sealed record Cancel(int Version);
    public void Map(RouteGroupBuilder api)
    {
        var plans = api.MapFeature("/subscription", "Company subscription");
        plans.MapGet("", (SubscriptionService service, CancellationToken ct) => service.ViewAsync(ct)).RequirePermission(Permissions.SettingsManage);
        plans.MapPost("/quote", (PlanSelection request, SubscriptionService service, CancellationToken ct) =>
            service.QuoteAsync(request, ct)).RequirePermission(Permissions.SettingsManage);
        plans.MapPost("/orders", (PlanSelection request, SubscriptionService service, CancellationToken ct) =>
            service.RequestAsync(request, ct)).RequirePermission(Permissions.SettingsManage);
        plans.MapPost("/orders/{id:guid}/cancel", async (Guid id, Cancel request, SubscriptionService service, CancellationToken ct) =>
        {
            await service.CancelAsync(id, request.Version, ct);
            return Results.NoContent();
        }).RequirePermission(Permissions.SettingsManage);
    }
}
