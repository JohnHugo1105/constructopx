/** A role a person can hold, in the words people use. Names match the API's role names. */
export interface RoleInfo {
  readonly name: string;
  readonly label: string;
  /** One plain line about what the role is for, shown where roles are chosen. */
  readonly description: string;
}

export const ROLES: readonly RoleInfo[] = [
  {
    name: 'Administrator',
    label: 'Administrator',
    description: 'Everything, including people and company settings.',
  },
  {
    name: 'ProjectManager',
    label: 'Project Manager',
    description: 'Manages projects and records attendance.',
  },
  {
    name: 'CostEngineer',
    label: 'Cost Engineer',
    description: 'Plans budgets and records project costs.',
  },
  {
    name: 'Accountant',
    label: 'Accountant',
    description: 'Records costs, runs payroll and reads the activity log.',
  },
  {
    name: 'WarehouseKeeper',
    label: 'Warehouse Keeper',
    description: 'Manages stock and warehouse records.',
  },
  {
    name: 'HrOfficer',
    label: 'HR Officer',
    description: 'Manages workers, attendance and payroll.',
  },
  {
    name: 'ShopClerk',
    label: 'Shop Clerk',
    description: 'Records shop jobs, requests payment and handles collections when Shop is active.',
  },
  {
    name: 'Viewer',
    label: 'Viewer',
    description: 'Can look at projects, costs, workers and stock, but not change them.',
  },
];

/**
 * What sits in the phone's bottom bar for each role, in order: a section of the menu by its key ("money"), or one page of a section by
 * its address when that page is a main job of its own ("/receiving" for the warehouse). Everything else a person may open is in the
 * account menu. A person holding several roles uses the first of their roles that is listed here.
 */
export const PHONE_BAR: Readonly<Record<string, readonly string[]>> = {
  Administrator: ['today', 'projects', 'money', 'people'],
  ProjectManager: ['today', 'projects', 'money', 'people'],
  CostEngineer: ['today', 'projects', 'money', 'stock'],
  Accountant: ['today', 'projects', 'money', 'people'],
  WarehouseKeeper: ['today', 'projects', '/receiving', '/stock'],
  HrOfficer: ['today', 'projects', 'people', '/payroll'],
  ShopClerk: ['money', 'projects'],
  Viewer: ['today', 'projects', 'money', 'people', 'stock'],
};

/** The bottom bar of the person's role, or nothing for a role that is not listed (the menu's own order is used then). */
export function phoneBar(roles: readonly string[]): readonly string[] {
  for (const role of roles) {
    const places = PHONE_BAR[role];
    if (places) return places;
  }
  return [];
}

/** "ProjectManager" becomes "Project Manager". An unknown role is spaced out rather than hidden. */
export function roleLabel(name: string): string {
  const known = ROLES.find((role) => role.name === name);
  return known ? known.label : name.replace(/([a-z])([A-Z])/g, '$1 $2');
}
