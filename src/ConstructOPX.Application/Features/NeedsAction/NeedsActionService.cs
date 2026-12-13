using ConstructOPX.Domain.Features.Subscriptions;
using ConstructOPX.Application.Common;
using ConstructOPX.Application.Features.Organizations;
using ConstructOPX.Application.Features.Receiving;
using ConstructOPX.Application.Features.Statutory;
using ConstructOPX.Domain.Features.Organizations;
using ConstructOPX.Domain.Features.Statutory;

namespace ConstructOPX.Application.Features.NeedsAction;

/// <summary>
/// The "Needs action" queue of the signed-in person. The groups come from the caller's own roles (a group they cannot act on is not
/// read and not returned); each group is a count and its eight most urgent rows, read from statuses that already exist. Nothing is stored,
/// sent or scheduled. The full read costs the organization (for today's date) plus at most two SQL statements per group; the count costs
/// the organization plus one batch for core counts and separate reads for other features. A caller with no group costs nothing.
/// </summary>
public sealed class NeedsActionService(INeedsActionReader reader, IReceivingReader receiving, StatutoryService statutory,
    IOrganizationRepository organizations, ICurrentUser currentUser, IClock clock, IEnumerable<INeedsActionSource> sources)
{
    public async Task<NeedsActionDto> GetAsync(CancellationToken cancellationToken)
    {
        var groups = AvailableGroups();
        var contributed = ContributedGroups();
        if (groups.Count == 0 && contributed.Count == 0) return new NeedsActionDto([]);

        var organization = await organizations.GetCurrentAsync(cancellationToken);
        var dates = new NeedsActionDates(organization.TodayLocal(clock.UtcNow));
        // One context answers every group, so the groups are read one after another.
        var counts = await CountsAsync(groups, dates, cancellationToken);
        var read = new List<NeedsActionGroupDto>(groups.Count + contributed.Count);
        foreach (var group in groups) read.Add(await ReadAsync(group, dates, organization, counts.GetValueOrDefault(group), cancellationToken));
        foreach (var source in contributed) read.Add(await source.ReadAsync(dates, NeedsActionRules.RowsShown, cancellationToken));
        return new NeedsActionDto(NeedsActionGroups.Ordered(read));
    }

    public async Task<NeedsActionCountDto> CountAsync(CancellationToken cancellationToken)
    {
        var groups = AvailableGroups();
        var contributed = ContributedGroups();
        if (groups.Count == 0 && contributed.Count == 0) return new NeedsActionCountDto(0);

        var dates = new NeedsActionDates((await organizations.GetCurrentAsync(cancellationToken)).TodayLocal(clock.UtcNow));
        var total = (await CountsAsync(groups, dates, cancellationToken)).Values.Sum();
        if (groups.Contains(NeedsActionGroup.DeliveriesExpected)) total += await receiving.CountAsync(DueBy(dates), cancellationToken);
        if (groups.Contains(NeedsActionGroup.StatutoryNeedsSetup) && (await TablesNeedingSetupAsync(dates, cancellationToken)).Count > 0) total++;
        foreach (var source in contributed) total += await source.CountAsync(dates, cancellationToken);
        return new NeedsActionCountDto(total);
    }

    /// <summary>The groups other features contribute that the caller may act on, decided from the caller's own roles.</summary>
    private IReadOnlyList<INeedsActionSource> ContributedGroups() => sources.Where(source => source.CanActOn(currentUser.Roles) &&
        currentUser.Grants.HasFlag(source.Key switch
        {
            "activities-behind" => Module.Planning,
            "time-clock-to-review" => Module.Payroll,
            _ => Module.None
        })).ToArray();

    private IReadOnlyList<NeedsActionGroup> AvailableGroups() => NeedsActionGroups.For(currentUser.Roles)
        .Where(group => currentUser.Grants.HasFlag(group switch
        {
            NeedsActionGroup.PurchaseOrdersToApprove or NeedsActionGroup.DeliveriesExpected => Module.Purchasing,
            NeedsActionGroup.BillsToIssue or NeedsActionGroup.BillsToChase => Module.Billing,
            NeedsActionGroup.ClaimsToCertify => Module.Subcontracts,
            NeedsActionGroup.PayrollToApprove or NeedsActionGroup.StatutoryNeedsSetup => Module.Payroll,
            NeedsActionGroup.ProgressNotUpdated => Module.Planning,
            _ => Module.None
        })).ToArray();

    private Task<IReadOnlyDictionary<NeedsActionGroup, int>> CountsAsync(IReadOnlyList<NeedsActionGroup> groups, NeedsActionDates dates,
        CancellationToken cancellationToken) =>
        reader.CountsAsync(groups.Where(group => group is not (NeedsActionGroup.DeliveriesExpected or NeedsActionGroup.StatutoryNeedsSetup))
            .ToArray(), dates, cancellationToken);

    private async Task<NeedsActionGroupDto> ReadAsync(NeedsActionGroup group, NeedsActionDates dates, Organization organization, int count,
        CancellationToken cancellationToken)
    {
        var key = NeedsActionGroups.Key(group);
        switch (group)
        {
            case NeedsActionGroup.DeliveriesExpected:
            {
                // The receiving read model selects quantities and names only, so this group can never carry an amount. Only orders due today or
                // earlier are listed (the receiving screen itself lists every open order).
                var page = await receiving.ListAsync(DueBy(dates), new PageRequest(1, NeedsActionRules.RowsShown), cancellationToken);
                return new NeedsActionGroupDto(key, page.OrderCount, page.Items.Select(order => NeedsActionRows.Delivery(order, dates.Today)).ToArray());
            }
            case NeedsActionGroup.StatutoryNeedsSetup:
            {
                var missing = await TablesNeedingSetupAsync(dates, cancellationToken);
                return missing.Count == 0
                    ? new NeedsActionGroupDto(key, 0, [])
                    : new NeedsActionGroupDto(key, 1, [NeedsActionRows.Statutory(missing)]);
            }
            default:
            {
                if (count == 0) return new NeedsActionGroupDto(key, 0, []);
                var records = await reader.TopAsync(group, dates, NeedsActionRules.RowsShown, cancellationToken);
                return new NeedsActionGroupDto(key, count,
                    records.Select(record => NeedsActionRows.From(group, record, dates.Today, organization.TodayLocal)).ToArray());
            }
        }
    }

    private static ReceivingOrderFilter DueBy(NeedsActionDates dates) => new(null, null, dates.Today);

    /// <summary>
    /// The agencies the statutory status reports as needing setup today, labelled for a sentence ("withholding tax" in lower case). Empty
    /// while the company has neither an active worker nor a draft payroll: tables matter once payroll is in use, and that check is only
    /// made when a table is missing.
    /// </summary>
    private async Task<IReadOnlyList<string>> TablesNeedingSetupAsync(NeedsActionDates dates, CancellationToken cancellationToken)
    {
        var status = await statutory.StatusAsync(dates.Today, cancellationToken);
        var missing = status.Agencies.Where(agency => agency.State == "NeedsSetup")
            .Select(agency => agency.Agency == nameof(StatutoryAgency.WithholdingTax) ? "withholding tax" : agency.Label).ToArray();
        return missing.Length > 0 && await reader.PayrollIsInUseAsync(cancellationToken) ? missing : [];
    }
}
