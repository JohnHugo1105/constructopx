import type { TabLink } from '../../shared/ui/tab-nav/tab-nav';
import { IconName } from '../../shared/ui/icon/icon';
import { bestMatch } from '../navigation/address';
import { NEEDS_ACTION_PERMISSIONS, Permission } from '../session/permissions';

export type SectionKey = 'today' | 'projects' | 'money' | 'people' | 'stock' | 'company';

/** One page of a section: a tab under the section's name. */
export interface NavPage {
  readonly label: string;
  readonly link: string;
  readonly icon: IconName;
  /** Shown to anyone holding at least one of these. */
  readonly permissions: readonly string[];
  /** And only to someone who also holds every one of these. */
  readonly requires?: readonly string[];
  /** What the menu calls the section for someone who may open only this page of it, when that is not the page's own name. */
  readonly alone?: string;
}

/** One entry of the menu. */
export interface NavSection {
  readonly key: SectionKey;
  readonly label: string;
  readonly icon: IconName;
  readonly pages: readonly NavPage[];
  /** Other addresses that belong to the section, so its entry stays marked there (the notifications belong to Today). */
  readonly also?: readonly string[];
  /** The entry carries the number of things that wait on the person. */
  readonly showsWaitingCount?: boolean;
}

/**
 * The whole menu: six places, named for what a person looks for, each holding the lists that belong together. A page or a section is
 * left out (not greyed out) for anyone who may not use it. To add a page, add a line here and a lazy route in app.routes.ts.
 */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    key: 'today',
    label: 'Today',
    icon: 'dashboard',
    // For people who see how projects stand, and people whose role acts on something; for anyone else the page could never fill.
    pages: [
      {
        label: 'Today',
        link: '/today',
        icon: 'dashboard',
        permissions: [Permission.costsRead, ...NEEDS_ACTION_PERMISSIONS],
      },
      { label: 'Tasks', link: '/tasks', icon: 'check-circle', permissions: [Permission.tasksUse] },
    ],
    also: ['/notifications'],
    showsWaitingCount: true,
  },
  {
    key: 'projects',
    label: 'Projects',
    icon: 'building',
    pages: [
      {
        label: 'Projects',
        link: '/projects',
        icon: 'building',
        permissions: [Permission.projectsRead],
      },
    ],
  },
  {
    key: 'money',
    label: 'Money',
    icon: 'receipt',
    pages: [
      {
        label: 'Orders',
        link: '/purchasing',
        icon: 'cart',
        permissions: [Permission.purchasingRead],
      },
      {
        label: 'Subcontracts',
        link: '/subcontracts',
        icon: 'contract',
        permissions: [Permission.subcontractsRead],
      },
      {
        label: 'Client bills',
        link: '/billing',
        icon: 'receipt',
        permissions: [Permission.billingRead],
      },
      {
        label: 'Suppliers',
        link: '/purchasing/suppliers',
        icon: 'truck',
        permissions: [Permission.purchasingRead, Permission.subcontractsRead],
        requires: [Permission.suppliersRead],
      },
      { label: 'Bonds', link: '/bonds', icon: 'shield', permissions: [Permission.bondsRead] },
      { label: 'Shop', link: '/shop', icon: 'receipt', permissions: [Permission.shopManage] },
      { label: 'Cash', link: '/cash', icon: 'payroll', permissions: [Permission.cashManage] },
    ],
  },
  {
    key: 'people',
    label: 'People',
    icon: 'users',
    pages: [
      {
        label: 'Workers',
        link: '/workers',
        icon: 'users',
        permissions: [Permission.workforceRead],
      },
      {
        label: 'Time clock',
        link: '/time-clock',
        icon: 'clock',
        permissions: [Permission.timeClockReview],
      },
      {
        label: 'Payroll',
        link: '/payroll',
        icon: 'payroll',
        permissions: [Permission.payrollRead],
      },
    ],
  },
  {
    key: 'stock',
    label: 'Stock',
    icon: 'stock',
    pages: [
      {
        label: 'Deliveries',
        link: '/receiving',
        icon: 'truck',
        permissions: [Permission.receivingRecord],
      },
      {
        label: 'Items',
        link: '/stock',
        icon: 'stock',
        permissions: [Permission.inventoryRead],
        alone: 'Stock',
      },
      {
        label: 'Employee supplies',
        link: '/supplies',
        icon: 'users',
        permissions: [Permission.inventoryManage],
      },
    ],
  },
  {
    key: 'company',
    label: 'Company',
    icon: 'sliders',
    pages: [
      {
        label: 'Users',
        link: '/admin/users',
        icon: 'users',
        permissions: [Permission.usersManage],
      },
      {
        label: 'Settings',
        link: '/admin/settings',
        icon: 'sliders',
        permissions: [Permission.settingsManage],
      },
      {
        label: 'Subscription',
        link: '/admin/subscription',
        icon: 'receipt',
        permissions: [Permission.settingsManage],
      },
      {
        label: 'Time clocks',
        link: '/admin/time-clocks',
        icon: 'clock',
        permissions: [Permission.settingsManage],
        requires: [Permission.timeClockManage],
      },
      {
        label: 'Setup check',
        link: '/admin/readiness',
        icon: 'check-circle',
        permissions: [Permission.settingsManage],
      },
      {
        label: 'Activity log',
        link: '/admin/audit',
        icon: 'clock',
        permissions: [Permission.auditRead],
      },
    ],
  },
];

/** The permissions behind the Record button: it is offered to anyone who can record at least one of its choices. */
export const RECORD_PERMISSIONS: readonly string[] = [
  Permission.attendanceWrite,
  Permission.receivingRecord,
  Permission.purchasingReceive,
  Permission.diaryWrite,
  Permission.progressWrite,
  Permission.costsWrite,
  Permission.billingManage,
  Permission.inventoryManage,
  Permission.shopManage,
  Permission.tasksUse,
];

/** The sections a person may use, each holding only the pages they may open. */
export function visibleSections(
  sections: readonly NavSection[],
  can: (permission: string) => boolean,
): NavSection[] {
  return sections
    .map((section) => ({
      ...section,
      pages: section.pages.filter(
        (page) => page.permissions.some(can) && (page.requires ?? []).every(can),
      ),
    }))
    .filter((section) => section.pages.length > 0);
}

/** What the rail, the phone's bottom bar and the account menu draw for one place. */
export interface NavEntry {
  readonly key: string;
  readonly label: string;
  readonly link: string;
  readonly icon: IconName;
  /** The entry is marked as the current one at these addresses and everything under them. */
  readonly prefixes: readonly string[];
  readonly showsWaitingCount: boolean;
}

/** A section as one entry. It opens the first page the person may use, and is called by that page when there is no other. */
export function sectionEntry(section: NavSection): NavEntry {
  const first = section.pages[0]!;
  const alone = section.pages.length === 1;
  return {
    key: section.key,
    label: alone ? (first.alone ?? first.label) : section.label,
    link: first.link,
    icon: alone ? first.icon : section.icon,
    prefixes: [...section.pages.map((page) => page.link), ...(section.also ?? [])],
    showsWaitingCount: section.showsWaitingCount ?? false,
  };
}

function pageEntry(page: NavPage): NavEntry {
  return {
    key: page.link,
    label: page.label,
    link: page.link,
    icon: page.icon,
    prefixes: [page.link],
    showsWaitingCount: false,
  };
}

export interface PhoneBar {
  readonly bar: readonly NavEntry[];
  /** The sections with no place on the bar; the account menu lists them, so every section stays reachable. */
  readonly rest: readonly NavEntry[];
}

/**
 * The phone's bottom bar: the places the person's role uses most (see PHONE_BAR), then the menu's own order while there is room. A page
 * that takes a place of its own is no longer part of its section's entry, so only one of the two is marked at a time.
 */
export function phoneBarOf(
  sections: readonly NavSection[],
  wanted: readonly string[],
  places: number,
): PhoneBar {
  const chosen: { readonly section: NavSection; readonly entry: NavEntry }[] = [];
  for (const place of wanted) {
    const section = sections.find((item) => item.key === place);
    const owner =
      section ?? sections.find((item) => item.pages.some((page) => page.link === place));
    if (!owner) continue;
    const page = section ? null : owner.pages.find((item) => item.link === place)!;
    chosen.push({ section: owner, entry: page ? pageEntry(page) : sectionEntry(owner) });
  }
  for (const section of sections)
    if (!chosen.some((item) => item.section.key === section.key))
      chosen.push({ section, entry: sectionEntry(section) });

  const shown = chosen.slice(0, places);
  const pagesShown = new Set(
    shown.map((item) => item.entry.key).filter((key) => key.startsWith('/')),
  );
  return {
    bar: shown.map(({ entry }) =>
      pagesShown.has(entry.key)
        ? entry
        : { ...entry, prefixes: entry.prefixes.filter((prefix) => !pagesShown.has(prefix)) },
    ),
    rest: sections
      .filter((section) => !shown.some((item) => item.section.key === section.key))
      .map(sectionEntry),
  };
}

/** Which entry an address belongs to, or null. */
export function currentEntry(entries: readonly NavEntry[], path: string): NavEntry | null {
  return (
    entries[
      bestMatch(
        path,
        entries.map((entry) => entry.prefixes),
      )
    ] ?? null
  );
}

/** The section whose list page is open, when it has other pages to switch to: its name and its tabs. Null anywhere else. */
export function sectionTabsAt(
  sections: readonly NavSection[],
  path: string,
): { readonly label: string; readonly tabs: readonly TabLink[] } | null {
  const section = sections.find((item) => item.pages.some((page) => page.link === path));
  if (!section || section.pages.length < 2) return null;
  return {
    label: section.label,
    tabs: section.pages.map((page) => ({ label: page.label, link: [page.link] })),
  };
}
