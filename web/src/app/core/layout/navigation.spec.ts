import { routes } from '../../app.routes';
import { NEEDS_ACTION_PERMISSIONS, Permission } from '../session/permissions';
import { phoneBar } from '../session/roles';
import {
  NAV_SECTIONS,
  NavEntry,
  NavSection,
  currentEntry,
  phoneBarOf,
  sectionEntry,
  sectionTabsAt,
  visibleSections,
} from './navigation';

const allowing =
  (...held: string[]) =>
  (permission: string) =>
    held.includes(permission);
const seenBy = (...held: string[]) => visibleSections(NAV_SECTIONS, allowing(...held));
const labels = (items: readonly { readonly label: string }[]) => items.map((item) => item.label);
const pagesOf = (sections: readonly NavSection[], key: string) =>
  labels(sections.find((section) => section.key === key)?.pages ?? []);
const everyone = visibleSections(NAV_SECTIONS, () => true);

describe('the menu', () => {
  it('has six places, and every list has a page in one of them', () => {
    expect(labels(everyone)).toEqual(['Today', 'Projects', 'Money', 'People', 'Stock', 'Company']);
    expect(everyone.map((section) => labels(section.pages))).toEqual([
      ['Today', 'Tasks'],
      ['Projects'],
      ['Orders', 'Subcontracts', 'Client bills', 'Suppliers', 'Bonds', 'Shop', 'Cash'],
      ['Workers', 'Time clock', 'Payroll'],
      ['Deliveries', 'Items', 'Employee supplies'],
      ['Users', 'Settings', 'Subscription', 'Time clocks', 'Setup check', 'Activity log'],
    ]);
  });

  it('leads to every page that can be opened, so none is found only by its address', () => {
    const shell = routes.find((route) => route.path === '')!;
    // Reached another way: the account menu, the bell, and the pages a person is sent to.
    const elsewhere = ['', 'change-password', 'notifications', 'not-allowed', '**'];
    const pages = shell.children!.filter((route) => !route.redirectTo).map((route) => route.path!);
    const onTheMenu = everyone.flatMap((section) => section.pages.map((page) => page.link));

    for (const page of pages.filter((path) => !elsewhere.includes(path)))
      expect(onTheMenu.some((link) => link === `/${page}` || link.startsWith(`/${page}/`))).toBe(
        true,
      );
  });

  it('leaves out what a person cannot use instead of greying it out', () => {
    const sections = seenBy(Permission.projectsRead, Permission.inventoryRead);

    expect(labels(sections)).toEqual(['Projects', 'Stock']);
    expect(pagesOf(sections, 'stock')).toEqual(['Items']);
  });

  it('opens a section on the first page the person may use', () => {
    const subcontractor = seenBy(Permission.subcontractsRead, Permission.billingRead);

    expect(sectionEntry(subcontractor[0]!)).toEqual(
      expect.objectContaining({ label: 'Money', link: '/subcontracts' }),
    );
  });

  it('gives a store keeper Deliveries and Items, and never Money, although they may look a supplier up', () => {
    const sections = seenBy(
      Permission.projectsRead,
      Permission.inventoryRead,
      Permission.inventoryManage,
      Permission.receivingRecord,
      Permission.suppliersRead,
    );

    expect(labels(sections)).toEqual(['Today', 'Projects', 'Stock']);
    expect(pagesOf(sections, 'stock')).toEqual(['Deliveries', 'Items', 'Employee supplies']);
  });

  it('lists Suppliers for whoever orders or subcontracts, when they may also read suppliers', () => {
    expect(pagesOf(seenBy(Permission.purchasingRead), 'money')).toEqual(['Orders']);
    expect(pagesOf(seenBy(Permission.subcontractsRead, Permission.suppliersRead), 'money')).toEqual(
      ['Subcontracts', 'Suppliers'],
    );
  });

  it('names a section after its only page for someone who can open nothing else in it', () => {
    const auditor = seenBy(Permission.projectsRead, Permission.auditRead);
    const clerk = seenBy(Permission.shopManage);

    expect(labels(auditor.map(sectionEntry))).toEqual(['Projects', 'Activity log']);
    expect(sectionEntry(auditor[1]!).link).toBe('/admin/audit');
    expect(labels(clerk.map(sectionEntry))).toEqual(['Shop']);
    // "Items" says too little on its own; every other page goes by its own name.
    expect(labels(seenBy(Permission.inventoryRead).map(sectionEntry))).toEqual(['Stock']);
    expect(
      labels(seenBy(Permission.bondsRead, Permission.workforceRead).map(sectionEntry)),
    ).toEqual(['Bonds', 'Workers']);
    // With a second page it is the section again.
    expect(labels(seenBy(Permission.shopManage, Permission.cashManage).map(sectionEntry))).toEqual([
      'Money',
    ]);
  });

  it('shows Today to anyone who sees how projects stand or acts on something, one permission at a time', () => {
    for (const permission of [Permission.costsRead, ...NEEDS_ACTION_PERMISSIONS])
      expect(labels(seenBy(Permission.projectsRead, permission))[0]).toBe('Today');
  });

  it('hides Today from someone whose page could never fill, although every role may read it', () => {
    expect(labels(seenBy(Permission.projectsRead, Permission.actionsRead))).toEqual(['Projects']);
  });

  it('puts the number of waiting things on Today, and on nothing else', () => {
    expect(
      everyone
        .map(sectionEntry)
        .filter((entry) => entry.showsWaitingCount)
        .map((entry) => entry.label),
    ).toEqual(['Today']);
  });
});

describe('the entry an address belongs to', () => {
  const entries = everyone.map(sectionEntry);
  const at = (path: string) => currentEntry(entries, path)?.label ?? null;

  it('marks the section for its lists and for every record under them', () => {
    expect(at('/projects/42/costs')).toBe('Projects');
    expect(at('/purchasing/orders/7')).toBe('Money');
    expect(at('/purchasing/suppliers/new')).toBe('Money');
    expect(at('/payroll/holidays')).toBe('People');
    expect(at('/receiving/9')).toBe('Stock');
    expect(at('/admin/users/3/edit')).toBe('Company');
  });

  it('keeps Today marked on a task and on the notifications', () => {
    expect(at('/tasks/5')).toBe('Today');
    expect(at('/notifications')).toBe('Today');
  });

  it('marks nothing on a page that belongs to no section', () => {
    expect(at('/change-password')).toBeNull();
  });
});

describe('the tabs of a section', () => {
  it('names the section and its pages on each of its lists', () => {
    const people = sectionTabsAt(everyone, '/time-clock')!;

    expect(people.label).toBe('People');
    expect(people.tabs).toEqual([
      { label: 'Workers', link: ['/workers'] },
      { label: 'Time clock', link: ['/time-clock'] },
      { label: 'Payroll', link: ['/payroll'] },
    ]);
  });

  it('shows none on a record, nor for a section with one page', () => {
    expect(sectionTabsAt(everyone, '/workers/8')).toBeNull();
    expect(sectionTabsAt(everyone, '/projects')).toBeNull();
    expect(sectionTabsAt(seenBy(Permission.workforceRead), '/workers')).toBeNull();
  });
});

describe('the phone’s bottom bar', () => {
  const barOf = (roles: readonly string[], sections = everyone, places = 4) =>
    phoneBarOf(sections, phoneBar(roles), places);
  const at = (bar: readonly NavEntry[], path: string) => currentEntry(bar, path)?.label ?? null;

  it('leads with the places the role uses most, and hands the rest to the account menu', () => {
    const { bar, rest } = barOf(['Administrator']);

    expect(labels(bar)).toEqual(['Today', 'Projects', 'Money', 'People']);
    expect(labels(rest)).toEqual(['Stock', 'Company']);
  });

  it('gives a main job a place of its own, and only one of the two entries is marked on it', () => {
    const { bar } = barOf(['HrOfficer']);

    expect(labels(bar)).toEqual(['Today', 'Projects', 'People', 'Payroll']);
    expect(at(bar, '/payroll/12')).toBe('Payroll');
    expect(at(bar, '/workers/8')).toBe('People');
  });

  it('gives the store Deliveries and Items side by side', () => {
    const keeper = seenBy(
      Permission.projectsRead,
      Permission.inventoryRead,
      Permission.receivingRecord,
      Permission.tasksUse,
    );
    const { bar, rest } = barOf(['WarehouseKeeper'], keeper);

    expect(labels(bar)).toEqual(['Today', 'Projects', 'Deliveries', 'Items']);
    expect(bar.map((entry) => entry.link)).toContain('/receiving');
    // Every page of Stock is one tap from either, so the section is not repeated in the account menu.
    expect(rest).toEqual([]);
  });

  it('skips a place the person cannot use, and fills the bar in the menu’s own order', () => {
    const { bar } = barOf(
      ['WarehouseKeeper'],
      seenBy(Permission.projectsRead, Permission.billingRead, Permission.workforceRead),
    );

    expect(labels(bar)).toEqual(['Projects', 'Client bills', 'Workers']);
  });

  it('leaves each role a way to every page it may open, from the bar, the account menu or a tab', () => {
    const reader = [Permission.projectsRead, Permission.tasksUse, Permission.inventoryRead];
    const roles: readonly (readonly [string, readonly string[], readonly string[]])[] = [
      [
        'WarehouseKeeper',
        [
          ...reader,
          Permission.receivingRecord,
          Permission.inventoryManage,
          Permission.suppliersRead,
        ],
        ['/today', '/tasks', '/projects', '/receiving', '/stock', '/supplies'],
      ],
      [
        'HrOfficer',
        [
          Permission.projectsRead,
          Permission.tasksUse,
          Permission.workforceRead,
          Permission.timeClockReview,
          Permission.payrollRead,
        ],
        ['/today', '/tasks', '/projects', '/workers', '/time-clock', '/payroll'],
      ],
      ['ShopClerk', [Permission.projectsRead, Permission.shopManage], ['/projects', '/shop']],
    ];
    for (const [role, permissions, pages] of roles) {
      const sections = seenBy(...permissions);
      const { bar, rest } = barOf([role], sections);
      const reached = [...bar, ...rest].flatMap(({ link }) => [
        link,
        ...(sectionTabsAt(sections, link)?.tabs.map((tab) => tab.link[0] as string) ?? []),
      ]);
      expect([...new Set(reached)].sort()).toEqual([...pages].sort());
    }
  });

  it('loses no section: each is on the bar or in the account menu', () => {
    for (const role of ['Administrator', 'Accountant', 'CostEngineer', 'Viewer', 'Mystery']) {
      const { bar, rest } = barOf([role]);
      expect(labels([...bar, ...rest]).sort()).toEqual(labels(everyone).sort());
    }
  });

  it('uses the first listed role of someone holding several, and the menu’s order for an unknown one', () => {
    expect(phoneBar(['Mystery', 'HrOfficer'])).toContain('/payroll');
    expect(phoneBar(['Mystery'])).toEqual([]);
    expect(labels(barOf(['Mystery']).bar)).toEqual(['Today', 'Projects', 'Money', 'People']);
  });
});
