import { NEEDS_ACTION_PERMISSIONS, Permission } from '../session/permissions';
import { mainJobLinks } from '../session/roles';
import { NAV_ITEMS, NavItem, sectionsOf, splitForBottomBar, visibleNavItems } from './navigation';

function allowing(...held: string[]) {
  return (...needed: readonly string[]) => needed.some((permission) => held.includes(permission));
}

const labels = (items: readonly NavItem[]) => items.map((item) => item.label);

describe('navigation', () => {
  it('shows an administrator every section', () => {
    const items = visibleNavItems(
      NAV_ITEMS,
      allowing(
        Permission.costsRead,
        Permission.projectsRead,
        Permission.workforceRead,
        Permission.payrollRead,
        Permission.inventoryRead,
        Permission.receivingRecord,
        Permission.usersManage,
      ),
    );

    expect(labels(items)).toEqual([
      'Dashboard',
      'Needs action',
      'Projects',
      'Workers',
      'Payroll',
      'Stock',
      'Receiving',
      'Admin',
    ]);
  });

  it('hides what a person cannot use instead of greying it out', () => {
    const warehouse = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.inventoryRead),
    );

    expect(labels(warehouse)).toEqual(['Projects', 'Stock']);
  });

  it('shows a warehouse keeper Receiving, and shows it to nobody who lacks the permission to record deliveries', () => {
    const keeper = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.inventoryRead, Permission.receivingRecord),
    );
    const purchaser = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.purchasingRead, Permission.purchasingReceive),
    );

    expect(labels(keeper)).toEqual(['Needs action', 'Projects', 'Stock', 'Receiving']);
    expect(labels(purchaser)).toEqual(['Needs action', 'Projects', 'Purchasing']);
    expect(NAV_ITEMS.find((item) => item.label === 'Receiving')?.link).toBe('/receiving');
  });

  it('names the Admin entry Activity log for someone who can only read it, and opens it', () => {
    const accountant = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.auditRead),
    );

    expect(labels(accountant)).toEqual(['Projects', 'Activity log']);
    expect(accountant[1]!.link).toBe('/admin/audit');
  });

  it('keeps every entry on the bottom bar while there are five or fewer', () => {
    const { primary, overflow } = splitForBottomBar(NAV_ITEMS.slice(0, 5));

    expect(primary).toHaveLength(5);
    expect(overflow).toHaveLength(0);
  });

  it('turns the fifth slot into "More" when there are more than five, so no destination is lost', () => {
    const { primary, overflow } = splitForBottomBar(NAV_ITEMS);

    expect(labels(primary)).toEqual(['Dashboard', 'Needs action', 'Tasks', 'Projects']);
    expect(labels(overflow)).toEqual([
      'Shop',
      'Cash and funding',
      'Purchasing',
      'Subcontracts',
      'Billing',
      'Bonds',
      'Workers',
      'Time clock',
      'Payroll',
      'Stock',
      'Receiving',
      'Admin',
    ]);
    expect(primary.length + 1).toBeLessThanOrEqual(5);
  });

  it('puts Needs action right after the Dashboard, with the waiting badge', () => {
    const entry = NAV_ITEMS[1]!;

    expect(entry).toEqual(
      expect.objectContaining({
        label: 'Needs action',
        link: '/needs-action',
        showsWaitingCount: true,
      }),
    );
    expect(NAV_ITEMS.filter((item) => item.showsWaitingCount)).toHaveLength(1);
  });

  it('shows Needs action to anyone whose role acts on something it lists, one permission at a time', () => {
    for (const permission of NEEDS_ACTION_PERMISSIONS) {
      expect(
        labels(visibleNavItems(NAV_ITEMS, allowing(Permission.projectsRead, permission))),
      ).toContain('Needs action');
    }
    const hr = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.workforceRead, Permission.attendanceWrite),
    );
    expect(labels(hr)).toEqual(['Needs action', 'Projects', 'Workers']);
  });

  it('hides Needs action from a Viewer, whose page could never fill, although every role may read it', () => {
    const viewer = visibleNavItems(
      NAV_ITEMS,
      allowing(
        Permission.actionsRead,
        Permission.projectsRead,
        Permission.costsRead,
        Permission.purchasingRead,
        Permission.billingRead,
        Permission.bondsRead,
        Permission.progressRead,
      ),
    );

    expect(labels(viewer)).not.toContain('Needs action');
  });

  it('files the entries under Money, People and Site, with the everyday ones and Admin standing without a heading', () => {
    const sections = sectionsOf(NAV_ITEMS).map((section) => [
      section.heading,
      labels(section.items),
    ]);

    expect(sections).toEqual([
      [null, ['Dashboard', 'Needs action', 'Tasks', 'Projects']],
      ['Money', ['Shop', 'Cash and funding', 'Purchasing', 'Subcontracts', 'Billing', 'Bonds']],
      ['People', ['Workers', 'Time clock', 'Payroll']],
      ['Site', ['Stock', 'Receiving']],
      [null, ['Admin']],
    ]);
  });

  it('shows a heading only when the person can see an entry under it', () => {
    const keeper = visibleNavItems(
      NAV_ITEMS,
      allowing(Permission.projectsRead, Permission.inventoryRead),
    );

    expect(sectionsOf(keeper).map((section) => section.heading)).toEqual([null, 'Site']);
  });

  it('gives every destination a place: the bonds register and the time clock review are no longer reached only by a link', () => {
    const links = NAV_ITEMS.map((item) => item.link);

    expect(links).toContain('/bonds');
    expect(links).toContain('/time-clock');
    expect(labels(visibleNavItems(NAV_ITEMS, allowing(Permission.timeClockReview)))).toContain(
      'Time clock',
    );
    expect(labels(visibleNavItems(NAV_ITEMS, allowing(Permission.bondsRead)))).toEqual(['Bonds']);
  });

  it('puts the pages a role uses most on the phone bar, and keeps the rest under More', () => {
    const everything = NAV_ITEMS;

    const keeper = splitForBottomBar(everything, 5, mainJobLinks(['WarehouseKeeper']));
    expect(labels(keeper.primary)).toEqual(['Stock', 'Receiving', 'Projects', 'Needs action']);
    expect(keeper.primary.length + keeper.overflow.length).toBe(everything.length);

    const hr = splitForBottomBar(everything, 5, mainJobLinks(['HrOfficer']));
    expect(labels(hr.primary)).toEqual(['Workers', 'Payroll', 'Time clock', 'Needs action']);
  });

  it('skips a main-job page the person cannot see, and fills the slot from the list', () => {
    const visible = visibleNavItems(
      NAV_ITEMS,
      allowing(
        Permission.projectsRead,
        Permission.inventoryRead,
        Permission.costsRead,
        Permission.purchasingRead,
        Permission.billingRead,
        Permission.workforceRead,
      ),
    );

    const { primary } = splitForBottomBar(visible, 5, mainJobLinks(['WarehouseKeeper']));

    expect(labels(primary)).toEqual(['Stock', 'Projects', 'Dashboard', 'Purchasing']);
  });

  it('uses the first listed role of a person holding several, and no preference for an unknown role', () => {
    expect(mainJobLinks(['Mystery', 'Accountant'])[0]).toBe('/payroll');
    expect(mainJobLinks(['Mystery'])).toEqual([]);
  });
});
