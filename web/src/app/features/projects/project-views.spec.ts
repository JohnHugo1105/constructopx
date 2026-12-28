import { Permission } from '../../core/session/permissions';
import { projectNavigation } from './project-views';

const all = () => true;
const only =
  (...permissions: string[]) =>
  (permission: string) =>
    permissions.includes(permission);

describe('projectNavigation', () => {
  it('groups everything a project holds under five tabs', () => {
    const { tabs } = projectNavigation('p1', '/projects/p1', all);

    expect(tabs.map((tab) => tab.label)).toEqual([
      'Overview',
      'Money',
      'Progress',
      'Site',
      'Documents',
    ]);
    // A tab opens on its first view, and stays marked while any of its other views is open.
    expect(tabs[1]).toEqual({
      label: 'Money',
      link: ['/projects', 'p1', 'budget'],
      exact: false,
      also: [
        ['/projects', 'p1', 'costs'],
        ['/projects', 'p1', 'purchases'],
        ['/projects', 'p1', 'subcontracts'],
        ['/projects', 'p1', 'billing'],
        ['/projects', 'p1', 'changes'],
      ],
    });
  });

  it('keeps every one of the twelve pages within reach', () => {
    const pages = [
      '',
      'budget',
      'progress',
      'changes',
      'costs',
      'purchases',
      'subcontracts',
      'billing',
      'team',
      'stock',
      'diary',
      'documents',
    ];
    const { tabs } = projectNavigation('p1', '/projects/p1', all);

    const reached = tabs
      .flatMap((tab) => [tab.link, ...(tab.also ?? [])])
      .map((link) => link[2] ?? '');
    expect([...reached].sort()).toEqual([...pages].sort());
  });

  it('offers the views of the open tab, and names the tab they belong to', () => {
    const money = projectNavigation('p1', '/projects/p1/costs', all);
    expect(money.openTab).toBe('Money');
    expect(money.views.map((view) => view.label)).toEqual([
      'Budget',
      'Costs',
      'Orders',
      'Subcontracts',
      'Client bills',
      'Changes',
    ]);

    const site = projectNavigation('p1', '/projects/p1/diary', all);
    expect(site.openTab).toBe('Site');
    expect(site.views.map((view) => view.label)).toEqual(['Crew', 'Site reports', 'Stock']);
  });

  it('shows no second row for a tab that holds one page', () => {
    for (const path of ['', '/progress', '/documents'])
      expect(projectNavigation('p1', `/projects/p1${path}`, all).views).toEqual([]);
    expect(projectNavigation('p1', '/projects/p1', all).openTab).toBe('Overview');
  });

  it('leaves out what the person may not read, and names a tab after the one view left in it', () => {
    const { tabs, views, openTab } = projectNavigation(
      'p1',
      '/projects/p1/stock',
      only(Permission.projectsRead, Permission.inventoryRead),
    );

    expect(tabs.map((tab) => tab.label)).toEqual(['Overview', 'Stock']);
    expect(tabs[1]!.link).toEqual(['/projects', 'p1', 'stock']);
    expect(views).toEqual([]);
    expect(openTab).toBe('Stock');
  });

  it('is not confused by another project whose id starts the same', () => {
    expect(projectNavigation('p1', '/projects/p10/costs', all).openTab).toBe('Overview');
  });
});
