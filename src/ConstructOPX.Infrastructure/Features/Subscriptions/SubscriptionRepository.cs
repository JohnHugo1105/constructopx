using ConstructOPX.Application.Features.Subscriptions;
using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ConstructOPX.Infrastructure.Features.Subscriptions;

internal sealed class SubscriptionRepository(ConstructOpxDbContext db) : ISubscriptionRepository
{
    private DbSet<SubscriptionOrder> Orders => db.Set<SubscriptionOrder>();
    public Task<SubscriptionOrder?> GetAsync(Guid id, CancellationToken ct) => Orders.SingleOrDefaultAsync(o => o.Id == id, ct);
    public Task<SubscriptionOrder?> RequestAsync(string key, CancellationToken ct) => Orders.SingleOrDefaultAsync(o => o.RequestKey == key, ct);
    public Task<SubscriptionOrder?> PendingAsync(CancellationToken ct) => Orders.SingleOrDefaultAsync(o => !o.Cancelled && o.Receipt == null, ct);
    public Task<SubscriptionOrder?> LastPaidAsync(CancellationToken ct) => Orders.Where(o => o.Receipt != null).OrderByDescending(o => o.EndsAtUtc).FirstOrDefaultAsync(ct);
    public void Add(SubscriptionOrder order) => Orders.Add(order);
}

internal sealed class SubscriptionConfiguration : IEntityTypeConfiguration<SubscriptionOrder>
{
    public void Configure(EntityTypeBuilder<SubscriptionOrder> b)
    {
        b.ToTable("SubscriptionOrders");
        b.Property(x => x.Breakdown).HasMaxLength(1400);
        b.Property(x => x.RequestKey).HasMaxLength(80);
        b.Property(x => x.QuoteKey).HasMaxLength(64);
        b.Property(x => x.Receipt).HasMaxLength(100);
        b.HasIndex(x => x.Receipt).IsUnique().HasFilter("[Receipt] IS NOT NULL");
        b.HasIndex(x => new { x.TenantId, x.RequestKey }).IsUnique();
        b.HasIndex(x => new { x.TenantId, x.EndsAtUtc });
        b.HasIndex(x => x.TenantId).IsUnique().HasFilter("[Receipt] IS NULL AND [Cancelled] = 0");
    }
}
