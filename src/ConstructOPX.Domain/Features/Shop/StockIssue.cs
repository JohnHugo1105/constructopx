using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Inventory;
using ConstructOPX.Domain.Features.Workforce;

namespace ConstructOPX.Domain.Features.Shop;

/// <summary>Employee accountability for a consumable issue or a loan. The stock ledger remains the source of quantities.</summary>
public sealed class StockIssue : AggregateRoot
{
    private StockIssue() { }
    public Guid WorkerId { get; private set; }
    public string Employee { get; private set; } = "";
    public Guid ItemId { get; private set; }
    public string Item { get; private set; } = "";
    public string Unit { get; private set; } = "";
    public Guid? JobId { get; private set; }
    public string Department { get; private set; } = "";
    public DateOnly Date { get; private set; }
    public DateOnly? Due { get; private set; }
    public DateOnly? ReturnedOn { get; private set; }
    public decimal Quantity { get; private set; }
    public decimal Outstanding { get; private set; }
    public bool Loan { get; private set; }
    public string? Inspection { get; private set; }
    public long AmountMinor { get; private set; }

    public static StockIssue Issue(InventoryItem item, Worker employee, ShopJob? job, string department, decimal quantity,
        DateOnly date, DateOnly? due, Guid user, DateOnly today, DateTimeOffset now)
    {
        if (employee.TenantId != item.TenantId || employee.Status != WorkerStatus.Active || date < employee.DateHired)
            throw new DomainRuleException("Choose an employee active on the issue date.");
        var loan = item.Category == InventoryCategory.Tool;
        if (!loan && item.Category != InventoryCategory.Consumable)
            throw new DomainRuleException("Choose a tool or consumable from the warehouse.");
        if (due < date || (job != null && (job.Date > date || job.TenantId != item.TenantId || loan)))
            throw new DomainRuleException("Check the job and return date.");
        var issue = new StockIssue
        {
            WorkerId = employee.Id, Employee = employee.FullName, ItemId = item.Id, Item = item.Description, Unit = item.Unit,
            JobId = job?.Id, Department = job?.Department ?? ShopRules.Department(department), Date = date, Due = loan ? due : null,
            Loan = loan, Quantity = Guard.PositiveQuantity(quantity, "quantity"), Outstanding = loan ? quantity : 0
        };
        issue.Initialize(Guid.NewGuid(), item.TenantId, now);
        if (!loan)
        {
            if (quantity * item.UnitCostMinor > ShopRules.Maximum) throw new DomainRuleException("The issue amount is too large.");
            issue.AmountMinor = LineAmounts.RoundToMinor(quantity * item.UnitCostMinor);
            if (job != null)
            {
                if (issue.AmountMinor <= 0) throw new DomainRuleException("Ask accounts to check this item’s cost before charging the job.");
                job.Issue(issue.AmountMinor, now);
            }
        }
        item.RecordIssue(loan ? MovementType.Loan : MovementType.Issue, quantity, date, employee.FullName, user, today, now);
        return issue;
    }

    public void Return(InventoryItem item, decimal quantity, string inspection, DateOnly date, Guid user, DateOnly today, DateTimeOffset now,
        ShopJob? job = null)
    {
        if (item.Id != ItemId || item.TenantId != TenantId || date < (ReturnedOn ?? Date) || quantity <= 0 ||
            (Loan ? quantity > Outstanding : ReturnedOn != null || quantity != Quantity || JobId != job?.Id))
            throw new DomainRuleException("Check the open quantity and the date before returning supplies.");
        Inspection = Guard.RequiredText(inspection, "inspection", "the condition or correction reason", 120);
        item.RecordIssue(MovementType.Return, quantity, date, $"{Employee} · {Inspection}", user, today, now, Loan);
        if (Loan) Outstanding -= quantity;
        else job?.Issue(-AmountMinor, now);
        ReturnedOn = date;
        Touch(now);
    }
}
