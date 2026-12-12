import { NEEDS_ACTION_PERMISSIONS, Permission } from '../session/permissions';
import { IconName } from '../../shared/ui/icon/icon';

/** The heading an entry sits under in the side list and the phone "More" sheet. The first few entries have none. */
export type NavGroup = 'Money' | 'People' | 'Site';

export interface NavItem {
  readonly label: string;
  readonly link: string;
  readonly icon: IconName;
  /** The entry is shown to anyone holding at least one of these. */
  readonly permissions: readonly string[];
  /** The entry carries the "Needs action" badge (how many things wait on the person). */
  readonly showsWaitingCount?: boolean;
  /** Where the entry is filed; left out for the everyday entries at the top and for Admin at the end. */
  readonly group?: NavGroup;
}

/**
 * The main navigation, in order, filed under Money, People and Site headings. An entry is hidden (not greyed out) from anyone who
 * cannot use it. To add a section, add a line here and a lazy route in app.routes.ts.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    label: 'Dashboard',
    link: '/dashboard',
    icon: 'dashboard',
    permissions: [Permission.costsRead],
  },
  {
    label: 'Needs action',
    link: '/needs-action',
    icon: 'check-circle',
    // Only people whose role acts on something see it, so nobody is sent to a page that can never fill.
    permissions: NEEDS_ACTION_PERMISSIONS,
    showsWaitingCount: true,
  },
  { label: 'Tasks', link: '/tasks', icon: 'check', permissions: [Permission.tasksUse] },
  {
    label: 'Projects',
    link: '/projects',
    icon: 'building',
    permissions: [Permission.projectsRead],
  },
  {
    label: 'Shop',
    link: '/shop',
    icon: 'receipt',
    permissions: [Permission.shopManage],
    group: 'Money',
  },
  {
    label: 'Cash and funding',
    link: '/cash',
    icon: 'payroll',
    permissions: [Permission.cashManage],
    group: 'Money',
  },
  {
    label: 'Purchasing',
    link: '/purchasing',
    icon: 'cart',
    permissions: [Permission.purchasingRead],
    group: 'Money',
  },
  {
    label: 'Subcontracts',
    link: '/subcontracts',
    icon: 'contract',
    permissions: [Permission.subcontractsRead],
    group: 'Money',
  },
  {
    label: 'Billing',
    link: '/billing',
    icon: 'receipt',
    permissions: [Permission.billingRead],
    group: 'Money',
  },
  {
    label: 'Bonds',
    link: '/bonds',
    icon: 'lock',
    permissions: [Permission.bondsRead],
    group: 'Money',
  },
  {
    label: 'Workers',
    link: '/workers',
    icon: 'users',
    permissions: [Permission.workforceRead],
    group: 'People',
  },
  {
    label: 'Time clock',
    link: '/time-clock',
    icon: 'clock',
    permissions: [Permission.timeClockReview, Permission.timeClockManage],
    group: 'People',
  },
  {
    label: 'Payroll',
    link: '/payroll',
    icon: 'payroll',
    permissions: [Permission.payrollRead],
    group: 'People',
  },
  {
    label: 'Stock',
    link: '/stock',
    icon: 'stock',
    permissions: [Permission.inventoryRead],
    group: 'Site',
  },
  {
    label: 'Receiving',
    link: '/receiving',
    icon: 'stock',
    permissions: [Permission.receivingRecord],
    group: 'Site',
  },
  {
    label: 'Admin',
    link: '/admin',
    icon: 'shield',
    permissions: [Permission.usersManage, Permission.settingsManage, Permission.auditRead],
  },
];

/** The entries a person may use. */
export function visibleNavItems(
  items: readonly NavItem[],
  hasAnyPermission: (...permissions: readonly string[]) => boolean,
): NavItem[] {
  return items
    .filter((item) => hasAnyPermission(...item.permissions))
    .map((item) => named(item, hasAnyPermission));
}

/** Admin opens the activity log and nothing else for a person who may only read it, so the entry says what they get. */
function named(
  item: NavItem,
  hasAnyPermission: (...permissions: readonly string[]) => boolean,
): NavItem {
  const onlyActivityLog =
    item.link === '/admin' &&
    hasAnyPermission(Permission.auditRead) &&
    !hasAnyPermission(Permission.usersManage, Permission.settingsManage);
  return onlyActivityLog ? { ...item, label: 'Activity log', link: '/admin/audit' } : item;
}

export interface BottomBarItems {
  readonly primary: readonly NavItem[];
  readonly overflow: readonly NavItem[];
}

export interface NavSection {
  /** The heading over the entries, or null for the entries that stand without one. */
  readonly heading: NavGroup | null;
  readonly items: readonly NavItem[];
}

/**
 * The entries cut into runs under their headings, in list order. An entry without a group stands without a heading, so the
 * everyday entries at the top and Admin at the end are not filed under a name that does not fit them. A heading only appears
 * when the person can see at least one entry under it.
 */
export function sectionsOf(items: readonly NavItem[]): NavSection[] {
  const sections: { heading: NavGroup | null; items: NavItem[] }[] = [];
  for (const item of items) {
    const heading = item.group ?? null;
    const last = sections[sections.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else sections.push({ heading, items: [item] });
  }
  return sections;
}

export interface BottomBarItems {
  readonly primary: readonly NavItem[];
  readonly overflow: readonly NavItem[];
}

/**
 * The bottom bar on a phone holds at most five entries. When there are more, the last slot becomes "More", which opens a sheet
 * with the rest, so every destination stays one tap away. `mainJob` lists the links the person's role uses most: those that the
 * person can see take the bar's slots first, in that order, and the remaining slots follow the list order.
 */
export function splitForBottomBar(
  items: readonly NavItem[],
  maxSlots = 5,
  mainJob: readonly string[] = [],
): BottomBarItems {
  if (items.length <= maxSlots) return { primary: items, overflow: [] };
  const slots = maxSlots - 1;
  const preferred = mainJob
    .map((link) => items.find((item) => item.link === link))
    .filter((item): item is NavItem => item !== undefined);
  const primary = [...new Set([...preferred, ...items])].slice(0, slots);
  return { primary, overflow: items.filter((item) => !primary.includes(item)) };
}
