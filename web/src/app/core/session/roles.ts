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
 * The pages each role opens most, in order. The phone's bottom bar gives these the first slots, and everything else stays one tap
 * away under "More". A person holding several roles uses the first of their roles that is listed here.
 */
export const MAIN_JOB_LINKS: Readonly<Record<string, readonly string[]>> = {
  Administrator: ['/dashboard', '/needs-action', '/projects', '/payroll'],
  ProjectManager: ['/projects', '/needs-action', '/tasks', '/dashboard'],
  CostEngineer: ['/projects', '/dashboard', '/purchasing', '/subcontracts'],
  Accountant: ['/payroll', '/billing', '/purchasing', '/projects'],
  WarehouseKeeper: ['/stock', '/receiving', '/projects', '/needs-action'],
  HrOfficer: ['/workers', '/payroll', '/time-clock', '/needs-action'],
  ShopClerk: ['/shop', '/projects'],
  Viewer: ['/dashboard', '/projects', '/workers', '/stock'],
};

/** The links the person's role uses most, or none for a role that is not listed. */
export function mainJobLinks(roles: readonly string[]): readonly string[] {
  for (const role of roles) {
    const links = MAIN_JOB_LINKS[role];
    if (links) return links;
  }
  return [];
}

/** "ProjectManager" becomes "Project Manager". An unknown role is spaced out rather than hidden. */
export function roleLabel(name: string): string {
  const known = ROLES.find((role) => role.name === name);
  return known ? known.label : name.replace(/([a-z])([A-Z])/g, '$1 $2');
}
