using System.Security.Cryptography;
using System.Text.Json;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Costing;
using ConstructOPX.Application.Features.Inventory;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Application.Features.Projects;
using ConstructOPX.Domain.Common;
using ConstructOPX.Domain.Features.Costing;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Shop;
using ConstructOPX.Domain.Features.Subscriptions;

namespace ConstructOPX.Application.Features.Shop;

public sealed class ShopService(IShopRepository store, IShopReader reader, ICurrentUser user, IClock clock, IUnitOfWork work,
    IAuditTrail audit, IOrganizationRepository companies, IInventoryRepository inventory, IProjectRepository projects,
    ICostEntryRepository costs, INumberSequence numbers)
{
    private sealed record Step(Organization Company, DateOnly Today, DateTimeOffset Now);

    private Task<Saved> SaveAsync<T>(Guid key, T request, Func<Step, CancellationToken, Task<Guid>> apply, CancellationToken token)
    {
        var fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { Action = typeof(T).Name, request })));
        return work.ExecuteSerializableAsync(async ct =>
        {
            if (await store.ReceiptAsync(key, ct) is { } prior)
            {
                if (prior.UserId != user.UserId || prior.Fingerprint != fingerprint)
                    throw new DomainRuleException("That request was already used. Check the last entry.");
                return new Saved(prior.ResultId);
            }
            var company = await companies.GetCurrentAsync(ct);
            if (company.CurrencyCode != "PHP") throw new DomainRuleException("The shop register requires a company using Philippine pesos.");
            var now = clock.UtcNow;
            var result = await apply(new Step(company, company.TodayLocal(now), now), ct);
            store.Add(new OperationReceipt(user.TenantId, key, user.UserId, fingerprint, result));
            audit.Record("Operations." + typeof(T).Name, typeof(T).Name, result, "Recorded a shop, supply or account action.");
            await work.SaveChangesAsync(ct);
            return new Saved(result);
        }, token);
    }

    private bool Can(string permission) => user.Grants.Allows(permission) && Permissions.IsAllowed(user.Roles, permission);

    private void RequireProjectCostAccess()
    {
        if (!Can(Permissions.CostsWrite)) throw new AccessRefusedException("Ask the accountant to charge the project.");
    }

    private async Task OpenAsync(DateOnly date, CancellationToken ct)
    {
        if (date <= await store.ClosedThroughAsync(ct))
            throw new DomainRuleException("This day has been closed. Record the correction on an open day.");
    }

    private AccountEntry Entry(EntryDetails data, Step step)
    {
        var entry = AccountEntry.Record(user.TenantId, data, step.Company.VatRateBps, step.Company.CurrencyCode, step.Today, step.Now);
        store.Add(entry);
        return entry;
    }

    public Task<Saved> CreateAsync(NewJob request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var input = request.Job ?? throw new DomainRuleException("Enter the job details.");
        await OpenAsync(input.Date, ct);
        if (input.Kind == JobKind.Counter && request.PaidInto == null || input.Kind != JobKind.Counter && request.PaidInto != null)
            throw new DomainRuleException("Choose a payment account for counter sales only or record the job on account.");
        var number = $"JO-{await numbers.NextAsync("shop-job", ct):D5}";
        var job = ShopJob.Open(user.TenantId, number, input, step.Company.CurrencyCode, step.Company.VatRateBps, step.Today, step.Now);
        if (job.ProjectId is { } id)
        {
            RequireProjectCostAccess();
            var project = await projects.GetAsync(id, ct) ?? throw new NotFoundException("the project");
            project.EnsureCanReceiveRecordsFor(null);
        }
        store.Add(job);
        if (request.PaidInto is { } account)
        {
            var payment = Entry(new(EntryKind.Collection, job.Date, job.AmountMinor, number, account, Reference: request.PaymentReference), step);
            payment.Apply([(job, job.AmountMinor)], step.Now);
        }
        if (job.Stage == JobStage.Released) await ChargeProjectAsync(job, step, ct);
        return job.Id;
    }, token);

    private async Task ChargeProjectAsync(ShopJob job, Step step, CancellationToken ct)
    {
        if (job.ProjectId is not { } id) return;
        var project = await projects.GetAsync(id, ct) ?? throw new NotFoundException("the project");
        costs.Add(CostEntry.RecordSystem(Guid.NewGuid(), user.TenantId, project, null, CostOrigin.Shop, job.Id,
            job.Number + " " + job.Description, ItemType.Other, 1, "l.s", job.AmountMinor, VatTreatment.Exempt, 0,
            step.Today, user.UserId, step.Now));
    }

    public Task<Saved> ChangeAsync(ChangeJob request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var job = (await JobsAsync([request.Id], ct))[request.Id];
        ConcurrencyGuard.Ensure(job.Version, request.Version);
        if (job.ProjectId != null) RequireProjectCostAccess();
        if (request.Stage == JobStage.Void)
        {
            await OpenAsync(job.Date, ct);
            job.Void(request.Reason, step.Now);
            if (job.ProjectId is { } projectId)
            {
                var project = await projects.GetAsync(projectId, ct) ?? throw new NotFoundException("that project");
                project.EnsureCanReceiveRecordsFor(null);
                foreach (var cost in await costs.ListByOriginAsync(CostOrigin.Shop, job.Id, ct))
                    if (cost.Status == CostEntryStatus.Posted) cost.Void(user.UserId, request.Reason, step.Now);
            }
        }
        else
        {
            job.Advance(request.Stage, step.Now);
            if (job.Stage == JobStage.Released) await ChargeProjectAsync(job, step, ct);
        }
        return job.Id;
    }, token);

    private async Task<Dictionary<Guid, ShopJob>> JobsAsync(Guid[] ids, CancellationToken ct)
    {
        if (ids is not { Length: > 0 and <= 100 } || ids.Distinct().Count() != ids.Length)
            throw new DomainRuleException("Choose 1 to 100 different jobs.");
        var jobs = await store.JobsAsync(ids, ct);
        if (jobs.Count != ids.Length) throw new NotFoundException("that job");
        return jobs;
    }

    public Task<Saved> BillAsync(BillJobs request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var jobs = await JobsAsync(request.Jobs, ct);
        if (jobs.Values.Select(j => (j.Customer, j.Tin, j.Address)).Distinct().Count() != 1)
            throw new DomainRuleException("Select jobs with matching customer and address details.");
        var number = $"SOA-{await numbers.NextAsync("shop-statement", ct):D5}";
        foreach (var job in jobs.Values) job.Bill(number, step.Today, step.Now);
        return request.Jobs[0];
    }, token);

    public Task<Saved> CollectAsync(TakePayment request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        if (request.Payment == null || request.Shares is not { Length: > 0 and <= 100 } || request.Shares.Any(x => x == null))
            throw new DomainRuleException("Choose the jobs and payment amounts.");
        await OpenAsync(request.Payment.Date, ct);
        var jobs = await JobsAsync(request.Shares.Select(x => x.JobId).ToArray(), ct);
        var entry = Entry(request.Payment, step);
        entry.Apply(request.Shares.Select(x => (jobs[x.JobId], x.AmountMinor)).ToArray(), step.Now);
        return entry.Id;
    }, token);

    public Task<Saved> RecordAsync(RecordEntry request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var data = request.Entry ?? throw new DomainRuleException("Enter the account details.");
        if (data.Kind is EntryKind.Cheque or EntryKind.Collection) throw new DomainRuleException("Record the payment against customer jobs.");
        if (request.Occurrences is < 1 or > 24 || request.Occurrences != 1 && data.Kind != EntryKind.Payable ||
            data.Due?.Year > 9997) throw new DomainRuleException("Schedule up to 24 monthly payments.");
        await OpenAsync(data.Date, ct);
        if (data.Kind == EntryKind.Opening && await store.HasOpeningAsync(data.Account, ct))
            throw new DomainRuleException("This account already has an opening amount.");
        var first = Entry(data, step);
        for (var n = 1; n < request.Occurrences; n++) Entry(data with { Due = data.Due?.AddMonths(n) }, step);
        return first.Id;
    }, token);

    public Task<Saved> ResolveAsync(ResolveEntry request, bool collection, CancellationToken token) =>
        SaveAsync(request.ClientRequestId, request, async (step, ct) =>
        {
            var entry = await store.EntryAsync(request.Id, ct) ?? throw new NotFoundException("the entry");
            if (collection != (entry.Kind is EntryKind.Collection or EntryKind.Cheque)) throw new NotFoundException("the entry");
            ConcurrencyGuard.Ensure(entry.Version, request.Version);
            await OpenAsync(request.Date, ct);
            var ids = entry.Shares.Select(s => s.JobId).ToArray();
            var jobs = ids.Length == 0 ? new Dictionary<Guid, ShopJob>() : await JobsAsync(ids, ct);
            entry.Resolve(request.State, request.Date, step.Today, request.Reason, jobs, step.Now);
            return entry.Id;
        }, token);

    public Task<Saved> CloseAsync(CloseDay request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        ShopRules.Date(request.Date, step.Today);
        await OpenAsync(request.Date, ct);
        var expected = await store.BalanceAsync(request.Date, ct);
        if (request.Expected != expected) throw new ConcurrencyConflictException();
        var close = DayClose.Close(user.TenantId, request.Date, expected, request.Counted ?? throw new DomainRuleException("Enter the actual balances."),
            request.Explanation, step.Now);
        store.Add(close);
        return close.Id;
    }, token);

    public Task<Saved> GiveAsync(GiveStock request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var item = await inventory.GetAsync(request.ItemId, ct) ?? throw new NotFoundException("the item");
        var worker = await store.WorkerAsync(request.WorkerId, ct) ?? throw new NotFoundException("the employee");
        ShopJob? job = null;
        if (!string.IsNullOrWhiteSpace(request.JobNumber))
        {
            if (!user.Grants.HasFlag(Module.Shop)) throw new AccessRefusedException("Shop jobs are unavailable.");
            job = await store.ByNumberAsync(request.JobNumber.Trim(), ct) ?? throw new NotFoundException("the job");
        }
        var issue = StockIssue.Issue(item, worker, job, request.Department, request.Quantity, request.Date, request.Due, user.UserId, step.Today, step.Now);
        store.Add(issue);
        return issue.Id;
    }, token);

    public Task<Saved> ReturnAsync(ReturnStock request, CancellationToken token) => SaveAsync(request.ClientRequestId, request, async (step, ct) =>
    {
        var issue = await store.IssueAsync(request.Id, ct) ?? throw new NotFoundException("the issue");
        ConcurrencyGuard.Ensure(issue.Version, request.Version);
        var item = await inventory.GetAsync(issue.ItemId, ct) ?? throw new NotFoundException("the item");
        var job = issue.JobId is { } id ? (await JobsAsync([id], ct))[id] : null;
        issue.Return(item, request.Quantity, request.Inspection, request.Date, user.UserId, step.Today, step.Now, job);
        return issue.Id;
    }, token);

    public async Task<BillingStatement> StatementAsync(Guid id, CancellationToken ct) =>
        await reader.StatementAsync(id, (await companies.GetCurrentAsync(ct)).Name, ct);

    public async Task<PagedResult<Receivable>> ReceivablesAsync(PageRequest page, CancellationToken ct) =>
        await reader.ReceivablesAsync((await companies.GetCurrentAsync(ct)).TodayLocal(clock.UtcNow), page, ct);

    public async Task<ShopSummary> SummaryAsync(DateOnly? date, CancellationToken ct)
    {
        var company = await companies.GetCurrentAsync(ct);
        var today = company.TodayLocal(clock.UtcNow);
        ShopRules.Date(date ?? today, today);
        return await reader.SummaryAsync(date ?? today, today, company.CurrencyCode, Can(Permissions.ShopManage), Can(Permissions.CashManage), ct);
    }
}
