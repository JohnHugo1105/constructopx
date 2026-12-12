using ConstructOPX.Domain.Features.Shop;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ConstructOPX.Infrastructure.Features.Shop;

internal sealed class ShopJobConfiguration : IEntityTypeConfiguration<ShopJob>
{
    public void Configure(EntityTypeBuilder<ShopJob> b)
    {
        b.ToTable("ShopJobs");
        b.Property(x => x.Department).HasMaxLength(80);
        b.Property(x => x.Customer).HasMaxLength(120);
        b.Property(x => x.Description).HasMaxLength(180);
        b.Property(x => x.Number).HasMaxLength(40);
        b.Property(x => x.Statement).HasMaxLength(40);
        b.Property(x => x.Tin).HasMaxLength(30);
        b.Property(x => x.Address).HasMaxLength(250);
        b.Property(x => x.Notes).HasMaxLength(300);
        b.Property(x => x.VoidReason).HasMaxLength(300);
        b.Property(x => x.Reference).HasMaxLength(60);
        b.Property(x => x.Unit).HasMaxLength(20);
        b.Property(x => x.Currency).HasMaxLength(3);
        b.Property(x => x.Quantity).HasPrecision(18, 4);
        b.HasIndex(x => new { x.TenantId, x.Number }).IsUnique();
        b.HasIndex(x => new { x.TenantId, x.Date, x.Id });
        b.HasIndex(x => new { x.TenantId, x.Statement });
        b.HasIndex(x => new { x.TenantId, x.Customer, x.Tin });
    }
}

internal sealed class AccountEntryConfiguration : IEntityTypeConfiguration<AccountEntry>
{
    public void Configure(EntityTypeBuilder<AccountEntry> b)
    {
        b.ToTable("ShopAccountEntries");
        b.Property(x => x.Department).HasMaxLength(80);
        b.Property(x => x.Description).HasMaxLength(200);
        b.Property(x => x.Payee).HasMaxLength(120);
        b.Property(x => x.Reference).HasMaxLength(80);
        b.Property(x => x.Tin).HasMaxLength(30);
        b.Property(x => x.Address).HasMaxLength(250);
        b.Property(x => x.Reason).HasMaxLength(300);
        b.Property(x => x.Currency).HasMaxLength(3);
        b.HasIndex(x => new { x.TenantId, x.PostedOn });
        b.HasIndex(x => new { x.TenantId, x.Date, x.Id });
        b.HasIndex(x => new { x.TenantId, x.State, x.Due });
        b.HasIndex(x => new { x.TenantId, x.Account, x.Kind });
        b.HasMany(x => x.Shares).WithOne().HasForeignKey(x => x.EntryId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class PaymentShareConfiguration : IEntityTypeConfiguration<PaymentShare>
{
    public void Configure(EntityTypeBuilder<PaymentShare> b)
    {
        b.ToTable("ShopPaymentShares");
        b.HasKey(x => new { x.TenantId, x.EntryId, x.JobId });
        b.HasOne<ShopJob>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class StockIssueConfiguration : IEntityTypeConfiguration<StockIssue>
{
    public void Configure(EntityTypeBuilder<StockIssue> b)
    {
        b.ToTable("StockIssues");
        b.Property(x => x.Employee).HasMaxLength(320);
        b.Property(x => x.Item).HasMaxLength(250);
        b.Property(x => x.Unit).HasMaxLength(60);
        b.Property(x => x.Department).HasMaxLength(80);
        b.Property(x => x.Inspection).HasMaxLength(120);
        b.Property(x => x.Quantity).HasPrecision(18, 4);
        b.Property(x => x.Outstanding).HasPrecision(18, 4);
        b.HasIndex(x => new { x.TenantId, x.Date, x.Id });
        b.HasIndex(x => new { x.TenantId, x.WorkerId, x.Due });
    }
}

internal sealed class CloseConfiguration : IEntityTypeConfiguration<DayClose>
{
    public void Configure(EntityTypeBuilder<DayClose> b)
    {
        b.ToTable("ShopCloses");
        b.Property(x => x.Explanation).HasMaxLength(300);
        b.HasIndex(x => new { x.TenantId, x.Date }).IsUnique();
    }
}

internal sealed class OperationReceiptConfiguration : IEntityTypeConfiguration<OperationReceipt>
{
    public void Configure(EntityTypeBuilder<OperationReceipt> b)
    {
        b.ToTable("OperationReceipts");
        b.HasKey(x => new { x.TenantId, x.RequestId });
        b.Property(x => x.Fingerprint).HasMaxLength(64);
    }
}
