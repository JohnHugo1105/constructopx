using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Domain.Common;
using static ConstructOPX.Application.Features.Costing.CsvExport;

namespace ConstructOPX.Application.Features.Shop;

public sealed class RegisterExportService(IShopReader reader)
{
    public async Task<byte[]> ExportAsync(RegisterQuery filter, bool jobs, CancellationToken ct)
    {
        var doc = jobs
            ? new Document("Date", "Job", "Stage", "Type", "Department", "Customer", "TIN", "Address", "Details", "Reference", "Statement",
                "Quantity", "Unit", "Unit price", "Discount", "Commission", "Currency", "Amount", "Tax treatment", "VAT", "Paid", "Pending", "Balance", "Direct costs", "Reason")
            : new Document("Date", "Kind", "Status", "Department", "Payee", "TIN", "Address", "Details", "Reference", "Account", "Destination",
                "Currency", "Amount", "Tax treatment", "VAT", "Due", "Posted", "Reversed", "Reason");
        for (var n = 1; ; n++)
        {
            var query = filter with { Page = new PageRequest(n, 100) };
            int total;
            if (jobs)
            {
                var page = await reader.JobsAsync(query, ct);
                total = page.Total;
                foreach (var j in page.Items)
                    doc.Row(Date(j.Date), Text(j.Number), j.Stage.ToString(), j.Kind.ToString(), Text(j.Department), Text(j.Customer), Text(j.Tin),
                        Text(j.Address), Text(j.Description), Text(j.Reference), Text(j.Statement), Quantity(j.Quantity), Text(j.Unit), Money(j.UnitPriceMinor),
                        Money(j.DiscountMinor), Money(j.CommissionMinor), j.Currency, Money(j.AmountMinor), j.Tax.ToString(), Money(j.VatMinor), Money(j.PaidMinor),
                        Money(j.PendingMinor), Money(j.OutstandingMinor), Money(j.LaborMinor + j.MaterialsMinor + j.IssuedMinor), Text(j.VoidReason));
            }
            else
            {
                var page = await reader.EntriesAsync(query, false, ct);
                total = page.Total;
                foreach (var e in page.Items)
                    doc.Row(Date(e.Date), e.Kind.ToString(), e.State.ToString(), Text(e.Department), Text(e.Payee), Text(e.Tin), Text(e.Address),
                        Text(e.Description), Text(e.Reference), e.Account.ToString(), e.Destination?.ToString() ?? "", e.Currency, Money(e.AmountMinor),
                        e.Tax.ToString(), Money(e.VatMinor), Day(e.Due), Day(e.PostedOn), Day(e.ReversedOn), Text(e.Reason));
            }
            if (total > 5000) throw new DomainRuleException("Choose a shorter period to export up to 5,000 records.");
            if (total <= n * 100) break;
        }
        return doc.ToArray();
    }

    private static string Day(DateOnly? date) => date is { } value ? Date(value) : "";
}
