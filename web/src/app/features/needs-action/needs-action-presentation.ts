import { Params } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { formatMoney } from '../../shared/presentation/money';
import { ChipTone } from '../../shared/ui/status-chip/status-chip';
import { IconName } from '../../shared/ui/icon/icon';
import { NeedsActionGroup, NeedsActionGroupKey, NeedsActionRow } from './needs-action.models';

/** Each group's heading, in the person's words. */
export const GROUP_HEADINGS: Readonly<Record<NeedsActionGroupKey, string>> = {
  'purchase-orders-to-approve': 'Purchase orders waiting for your approval',
  'change-orders-to-approve': 'Change orders waiting for your approval',
  'bills-to-issue': 'Bills ready to issue',
  'claims-to-certify': 'Subcontract claims to certify',
  'payroll-to-approve': 'Payroll waiting for approval',
  'bills-to-chase': 'Overdue bills to chase',
  'deliveries-expected': 'Deliveries due or late',
  'bonds-to-attend': 'Bonds that have expired or expire soon',
  'progress-not-updated': 'Progress not updated for 14 days',
  'attendance-not-recorded': 'Attendance not recorded yesterday',
  'statutory-needs-setup': 'Contribution and tax tables need setup',
  'tasks-assigned': 'Tasks assigned to you',
  'diary-not-written': 'Site diary not written yesterday',
  'documents-expiring': 'Documents that have expired or expire soon',
  'activities-behind': 'Schedule activities past their planned finish',
  'time-clock-to-review': 'Time clock scans to review',
};

/** What the person can do, as far as the links go: it decides which page a delivery opens and whether "See all" exists. */
export interface LinkContext {
  readonly can: (permission: string) => boolean;
}

export type Link = readonly (string | number)[];

/** The page where the record is decided: the group and the ids the server sent decide it, never a route from the server. */
export function rowLink(key: NeedsActionGroupKey, row: NeedsActionRow, context: LinkContext): Link {
  switch (key) {
    case 'purchase-orders-to-approve':
      return ['/purchasing/orders', row.id];
    case 'change-orders-to-approve':
      return ['/projects', row.projectId ?? '', 'changes'];
    case 'bills-to-issue':
    case 'bills-to-chase':
      return ['/billing/bills', row.id];
    case 'claims-to-certify':
      return ['/subcontracts', row.parentId ?? row.id];
    case 'payroll-to-approve':
      return ['/payroll', row.id];
    case 'deliveries-expected':
      // Someone who may not read purchase orders (a Warehouse Keeper) records it on the quantity-only receiving page.
      return context.can(Permission.purchasingRead)
        ? ['/purchasing/orders', row.id]
        : ['/receiving', row.id];
    case 'bonds-to-attend':
      return ['/bonds', row.id];
    case 'progress-not-updated':
      return ['/projects', row.id, 'progress'];
    case 'attendance-not-recorded':
      return ['/projects', row.id, 'team'];
    case 'statutory-needs-setup':
      return ['/payroll/statutory'];
    case 'tasks-assigned':
      return ['/tasks', row.id];
    case 'diary-not-written':
      return ['/projects', row.id, 'diary'];
    case 'documents-expiring':
      return ['/projects', row.projectId ?? '', 'documents'];
    case 'activities-behind':
      return ['/projects', row.id, 'progress'];
    case 'time-clock-to-review':
      // The row is a project: its earliest day waiting opens by default.
      return ['/time-clock', row.id];
  }
}

export interface SeeAll {
  readonly link: Link;
  readonly queryParams: Params;
}

/**
 * The groups whose count equals an existing list: "See all 12" leads there. A list qualifies only when it shows exactly the records the
 * count counts, never a wider one, or the person sees a different number after the click. None qualifies today: the purchase order list
 * also holds drafts of archived projects, and the receiving list holds every open order, not just the due ones. The page then says
 * "N in total".
 */
const SEE_ALL_LISTS: Partial<Record<NeedsActionGroupKey, (context: LinkContext) => SeeAll | null>> =
  {};

/** The existing list that shows exactly the same records as the group's count, or null when there is none. */
export function seeAllLink(key: NeedsActionGroupKey, context: LinkContext): SeeAll | null {
  return SEE_ALL_LISTS[key]?.(context) ?? null;
}

export interface UrgentChip {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
}

/** An urgent row says so in words and with an icon, never colour alone. */
export function urgentChip(key: NeedsActionGroupKey): UrgentChip {
  switch (key) {
    case 'bonds-to-attend':
    case 'documents-expiring':
      return { label: 'Expired', tone: 'danger', icon: 'warning' };
    case 'deliveries-expected':
      return { label: 'Late', tone: 'danger', icon: 'clock' };
    case 'time-clock-to-review':
      // Urgent here means a day whose scans don't pair up or a worker not posted there: it needs a look, it isn't late.
      return { label: 'Check scans', tone: 'warning', icon: 'warning' };
    case 'activities-behind':
      return { label: 'Behind', tone: 'warning', icon: 'clock' };
    default:
      return { label: 'Overdue', tone: 'danger', icon: 'clock' };
  }
}

/** The query a row's page opens with (empty for most): a schedule that is behind opens the Schedule view of the Progress tab, not the progress form. */
export function rowQuery(key: NeedsActionGroupKey): Params {
  return key === 'activities-behind' ? { view: 'schedule' } : {};
}

/** When a thing wants attention: a decision only this person can make, work for today, or something to keep in view. */
export type WaitingPartKey = 'decide' | 'today' | 'later';

const PART_NAMES: Readonly<Record<WaitingPartKey, string>> = {
  decide: 'Decide',
  today: 'Do today',
  later: 'Coming up',
};

interface Kind {
  readonly part: WaitingPartKey;
  readonly icon: IconName;
  /** What the row asks for, from the record's own label ("PO-0012, Visayas Steel"). A project's row names the job instead. */
  readonly title: (label: string) => string;
  /** The word on the row's button. Nothing is decided from the list: it opens the record. */
  readonly act: string;
}

/** "Progress bill for Harbor Logistics" goes into a sentence as "progress bill…"; a document number keeps its capitals. */
function inSentence(label: string): string {
  return /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

const KINDS: Readonly<Record<NeedsActionGroupKey, Kind>> = {
  'purchase-orders-to-approve': {
    part: 'decide',
    icon: 'cart',
    title: (label) => `Approve order ${label}`,
    act: 'Review',
  },
  'change-orders-to-approve': {
    part: 'decide',
    icon: 'swap',
    title: (label) => `Approve change ${label}`,
    act: 'Review',
  },
  'bills-to-issue': {
    part: 'decide',
    icon: 'receipt',
    title: (label) => `Issue the ${inSentence(label)}`,
    act: 'Review',
  },
  'claims-to-certify': {
    part: 'decide',
    icon: 'contract',
    title: (label) => `Certify the ${inSentence(label)}`,
    act: 'Review',
  },
  'payroll-to-approve': {
    part: 'decide',
    icon: 'payroll',
    title: (label) => `Approve the ${inSentence(label)}`,
    act: 'Review',
  },
  'bills-to-chase': {
    part: 'today',
    icon: 'receipt',
    title: (label) => `Collect ${label}`,
    act: 'Open',
  },
  'deliveries-expected': {
    part: 'today',
    icon: 'truck',
    title: (label) => `Receive ${label}`,
    act: 'Open',
  },
  'progress-not-updated': {
    part: 'today',
    icon: 'sliders',
    title: () => 'Update progress',
    act: 'Update',
  },
  'attendance-not-recorded': {
    part: 'today',
    icon: 'users',
    title: () => 'Record yesterday’s hours',
    act: 'Record',
  },
  'time-clock-to-review': {
    part: 'today',
    icon: 'clock',
    title: () => 'Confirm time clock hours',
    act: 'Review',
  },
  'diary-not-written': {
    part: 'today',
    icon: 'pencil',
    title: () => 'Write the site report',
    act: 'Write',
  },
  'activities-behind': {
    part: 'today',
    icon: 'calendar',
    title: () => 'Check the schedule',
    act: 'Open',
  },
  'tasks-assigned': { part: 'later', icon: 'check-circle', title: (label) => label, act: 'Open' },
  'bonds-to-attend': { part: 'later', icon: 'shield', title: (label) => label, act: 'Open' },
  'documents-expiring': {
    part: 'later',
    icon: 'archive',
    title: (label) => `Renew: ${label}`,
    act: 'Open',
  },
  'statutory-needs-setup': {
    part: 'later',
    icon: 'sliders',
    title: () => 'Set up the contribution and tax tables',
    act: 'Set up',
  },
};

export interface WaitingRow {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  /** The project and why it waits, in one line. */
  readonly about: string;
  readonly amount: string;
  readonly urgent: UrgentChip | null;
  readonly act: string;
  readonly link: Link;
  readonly queryParams: Params;
}

export interface WaitingPart {
  readonly key: WaitingPartKey;
  readonly name: string;
  readonly rows: readonly WaitingRow[];
  /** Kinds with more waiting than the server lists: a link to the list that holds them all, or the number in words. */
  readonly more: readonly {
    readonly text: string;
    readonly link: Link | null;
    readonly queryParams: Params;
  }[];
}

export interface WaitingContext extends LinkContext {
  readonly currencyCode: string;
  /** The company's business date tomorrow: a task due by then is work for today. */
  readonly tomorrow: string;
}

/** Something late is work for today whatever its kind; so is a task due by tomorrow. */
function partOf(key: NeedsActionGroupKey, row: NeedsActionRow, tomorrow: string): WaitingPartKey {
  const usual = KINDS[key].part;
  if (usual !== 'later') return usual;
  const dueSoon = key === 'tasks-assigned' && row.dueDate !== null && row.dueDate <= tomorrow;
  return row.isUrgent || dueSoon ? 'today' : 'later';
}

/**
 * Everything that waits, sorted into what to decide, what to do today and what is coming up. Late things come first in each part, then
 * the server's own order. Parts with nothing in them are left out.
 */
export function waitingParts(
  groups: readonly NeedsActionGroup[],
  context: WaitingContext,
): WaitingPart[] {
  const partOfRow = (group: NeedsActionGroup, row: NeedsActionRow) =>
    partOf(group.key, row, context.tomorrow);
  const waiting = groups.flatMap((group) =>
    group.rows.map((row, index) => ({
      part: partOfRow(group, row),
      row: {
        key: `${group.key}-${row.id}-${index}`,
        icon: KINDS[group.key].icon,
        title: KINDS[group.key].title(row.label),
        about: [row.projectName, row.detail].filter(Boolean).join('. '),
        amount:
          row.amountMinor === undefined || row.amountMinor === null
            ? ''
            : formatMoney(row.amountMinor, context.currencyCode),
        urgent: row.isUrgent ? urgentChip(group.key) : null,
        act: KINDS[group.key].act,
        link: rowLink(group.key, row, context),
        queryParams: rowQuery(group.key),
      } satisfies WaitingRow,
    })),
  );
  // The server lists the most urgent first, so the ones it leaves out come after the last one listed: that is where they are counted.
  const cut = groups
    .filter((group) => group.rows.length > 0 && group.count > group.rows.length)
    .map((group) => ({ group, part: partOfRow(group, group.rows.at(-1)!) }));

  return (Object.keys(PART_NAMES) as WaitingPartKey[])
    .map((key) => {
      const rows = waiting.filter((item) => item.part === key).map((item) => item.row);
      return {
        key,
        name: PART_NAMES[key],
        rows: [...rows.filter((row) => row.urgent), ...rows.filter((row) => !row.urgent)],
        more: cut
          .filter(({ part }) => part === key)
          .map(({ group }) => {
            const list = seeAllLink(group.key, context);
            return {
              text: list
                ? `${GROUP_HEADINGS[group.key]}: see all ${group.count}`
                : `${GROUP_HEADINGS[group.key]}: ${group.count} in total, ${group.rows.length === 1 ? 'the most urgent one is' : `the ${group.rows.length} most urgent are`} listed.`,
              link: list?.link ?? null,
              queryParams: list?.queryParams ?? {},
            };
          }),
      };
    })
    .filter((part) => part.rows.length > 0 || part.more.length > 0);
}

/** The sum of the groups' counts: the badge's number. */
export function totalOf(groups: readonly NeedsActionGroup[]): number {
  return groups.reduce((sum, group) => sum + group.count, 0);
}
