import { Permission } from '../../core/session/permissions';
import { TabLink } from '../../shared/ui/tab-nav/tab-nav';

interface ProjectView {
  readonly label: string;
  /** The address under the project; empty for the Overview. */
  readonly path: string;
  /** Who may open it; null for everyone who may see the project. */
  readonly permission: string | null;
}

interface ProjectTab {
  readonly label: string;
  readonly views: readonly ProjectView[];
}

/** The five tabs of a project, each with the views inside it. A view is left out for anyone who may not read it. */
const PROJECT_TABS: readonly ProjectTab[] = [
  { label: 'Overview', views: [{ label: 'Overview', path: '', permission: null }] },
  {
    label: 'Money',
    views: [
      { label: 'Budget', path: 'budget', permission: Permission.costsRead },
      { label: 'Costs', path: 'costs', permission: Permission.costsRead },
      { label: 'Orders', path: 'purchases', permission: Permission.purchasingRead },
      { label: 'Subcontracts', path: 'subcontracts', permission: Permission.subcontractsRead },
      { label: 'Client bills', path: 'billing', permission: Permission.billingRead },
      { label: 'Changes', path: 'changes', permission: Permission.changeOrdersRead },
    ],
  },
  {
    label: 'Progress',
    views: [{ label: 'Progress', path: 'progress', permission: Permission.progressRead }],
  },
  {
    label: 'Site',
    views: [
      { label: 'Crew', path: 'team', permission: Permission.workforceRead },
      { label: 'Site reports', path: 'diary', permission: Permission.diaryRead },
      { label: 'Stock', path: 'stock', permission: Permission.inventoryRead },
    ],
  },
  {
    label: 'Documents',
    views: [{ label: 'Documents', path: 'documents', permission: Permission.documentsRead }],
  },
];

export interface ProjectNavigation {
  readonly tabs: readonly TabLink[];
  /** The views of the open tab, when it holds more than one. */
  readonly views: readonly TabLink[];
  readonly openTab: string;
}

/** What a person may open of a project, and where they are in it. A tab with one view left takes that view's name ("Stock", not "Site"). */
export function projectNavigation(
  id: string,
  path: string,
  can: (permission: string) => boolean,
): ProjectNavigation {
  const base = ['/projects', id];
  const link = (view: ProjectView) => (view.path ? [...base, view.path] : base);
  const allowed = PROJECT_TABS.map((tab) => ({
    ...tab,
    views: tab.views.filter((view) => view.permission === null || can(view.permission)),
  })).filter((tab) => tab.views.length > 0);
  const name = (tab: ProjectTab) => (tab.views.length === 1 ? tab.views[0]!.label : tab.label);

  const under = path.startsWith(`/projects/${id}/`) ? path.split('/')[3] : '';
  const open = allowed.find((tab) => tab.views.some((view) => view.path === under));
  return {
    tabs: allowed.map((tab) => ({
      label: name(tab),
      link: link(tab.views[0]!),
      exact: tab.views[0]!.path === '',
      also: tab.views.slice(1).map(link),
    })),
    views:
      open && open.views.length > 1
        ? open.views.map((view) => ({ label: view.label, link: link(view) }))
        : [],
    openTab: open ? name(open) : '',
  };
}
