import { Permission } from '../../core/session/permissions';

/** What a person's day starts with: where a project will finish, money owed by clients, hours to confirm, or the next delivery. */
export type TodayLead = 'cost' | 'owed' | 'hours' | 'delivery';

interface LeadRule {
  readonly lead: TodayLead;
  /** The person needs one of these to see the figures behind it. */
  readonly permissions: readonly string[];
}

const COST: LeadRule = { lead: 'cost', permissions: [Permission.costsRead] };
const OWED: LeadRule = { lead: 'owed', permissions: [Permission.billingRead] };
const HOURS: LeadRule = {
  lead: 'hours',
  permissions: [Permission.timeClockReview, Permission.attendanceWrite],
};
const DELIVERY: LeadRule = { lead: 'delivery', permissions: [Permission.receivingRecord] };

/** The order each role would want it in. The first one the person may see leads the page. */
const BY_ROLE: Readonly<Record<string, readonly LeadRule[]>> = {
  Administrator: [COST, OWED],
  ProjectManager: [COST],
  CostEngineer: [COST],
  Viewer: [COST],
  Accountant: [OWED, COST],
  HrOfficer: [HOURS],
  WarehouseKeeper: [DELIVERY],
};
const ANYONE: readonly LeadRule[] = [COST, HOURS, DELIVERY];

/**
 * The lead of a person's Today page, or null when no figure is theirs to see (the waiting list then opens the page). The role decides
 * what matters first; the permissions decide what they may see, so a company without client billing never leads with it.
 */
export function leadFor(
  roles: readonly string[],
  can: (permission: string) => boolean,
): TodayLead | null {
  const wanted = [...roles.flatMap((role) => BY_ROLE[role] ?? []), ...ANYONE];
  return wanted.find((rule) => rule.permissions.some(can))?.lead ?? null;
}
