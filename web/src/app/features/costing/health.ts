import { ChipTone, BUDGET_HEALTH } from '../../shared/ui/status-chip/status-chip';
import { IconName } from '../../shared/ui/icon/icon';
import { formatMoneyShort } from '../../shared/presentation/money';
import { Figures, Health, HealthSignal, OrderedFigures } from './costing.models';

/** How a health looks and how urgent it is, in one place: the dashboard, the budget breakdown and every chip agree. */
export interface HealthPresentation {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
  /** 0 is the worst: lists put the smallest number first. */
  readonly severity: number;
  /** One short sentence for places that explain the state. */
  readonly meaning: string;
}

export const HEALTH_PRESENTATION: Record<Health, HealthPresentation> = {
  OverBudget: {
    label: 'Over budget',
    tone: BUDGET_HEALTH['over-budget'].tone,
    icon: BUDGET_HEALTH['over-budget'].icon,
    severity: 0,
    meaning: 'More has been spent than was budgeted.',
  },
  Unbudgeted: {
    label: 'Unbudgeted',
    tone: BUDGET_HEALTH.unbudgeted.tone,
    icon: BUDGET_HEALTH.unbudgeted.icon,
    severity: 1,
    meaning: 'Money was spent where no budget was set.',
  },
  NearLimit: {
    label: 'Near limit',
    tone: BUDGET_HEALTH['near-limit'].tone,
    icon: BUDGET_HEALTH['near-limit'].icon,
    severity: 2,
    meaning: '90% or more of the budget is used.',
  },
  OnTrack: {
    label: 'On track',
    tone: BUDGET_HEALTH['on-track'].tone,
    icon: BUDGET_HEALTH['on-track'].icon,
    severity: 3,
    meaning: 'Less than 90% of the budget is used.',
  },
  NoActivity: {
    label: 'No activity',
    tone: 'neutral',
    icon: 'clock',
    severity: 4,
    meaning: 'Nothing is budgeted or spent yet.',
  },
};

/** The API's word for a health, or "No activity" for a word this client does not know (so a new one never breaks a page). */
export function healthOf(value: string | null | undefined): Health {
  return value !== null && value !== undefined && Object.hasOwn(HEALTH_PRESENTATION, value)
    ? (value as Health)
    : 'NoActivity';
}

export function presentHealth(value: string | null | undefined): HealthPresentation {
  return HEALTH_PRESENTATION[healthOf(value)];
}

/**
 * The chip for a project: the server's worst-of-all-signals verdict, worded for what it is about. Money spent keeps the plain words
 * ("Over budget"); orders not billed yet and the pace of the work say so ("Likely ₱10.84M over budget"), so a project is never "On track"
 * beside a forecast that finishes over budget. Without a status the plain health is shown.
 */
export function presentStatus(
  status: HealthSignal | null | undefined,
  fallbackHealth: string,
  currency: string,
): HealthPresentation {
  if (!status) return presentHealth(fallbackHealth);
  const base = presentHealth(status.health);
  if (status.source === 'Spent') return base;
  const over = formatMoneyShort(status.overBudgetMinor, currency);
  const words: Partial<Record<Health, string>> =
    status.source === 'Forecast'
      ? {
          OverBudget: `Likely ${over} over budget`,
          NearLimit: 'Likely near the limit',
          OnTrack: 'On course',
        }
      : {
          OverBudget: `${over} over budget with orders`,
          Unbudgeted: 'Ordered without a budget',
          NearLimit: 'Near the limit with orders',
        };
  return { ...base, label: words[healthOf(status.health)] ?? base.label };
}

/** One slice of the budget: a division, a work item, a sub-project. What is ordered is known only for the first two. */
export type BudgetSlice = Figures & Partial<OrderedFigures>;

/** The worse of "money spent" and "money spent and ordered", so a slice whose orders will break its budget is never called on track. */
export function sliceHealth(slice: BudgetSlice): Health {
  const spent = healthOf(slice.health);
  const promised = slice.forecastHealth === undefined ? spent : healthOf(slice.forecastHealth);
  return HEALTH_PRESENTATION[promised].severity < HEALTH_PRESENTATION[spent].severity
    ? promised
    : spent;
}

/** The chip of one slice. When only the orders make it worse, it says so. A budget nothing has touched is "Not started". */
export function presentSlice(slice: BudgetSlice): HealthPresentation {
  const spent = healthOf(slice.health);
  const worst = sliceHealth(slice);
  const base = HEALTH_PRESENTATION[worst];
  if (worst === 'OnTrack' && slice.actualMinor === 0 && !slice.committedMinor)
    return { ...HEALTH_PRESENTATION.NoActivity, label: 'Not started' };
  if (worst === spent) return worst === 'Unbudgeted' ? { ...base, label: 'No budget' } : base;
  const withOrders: Partial<Record<Health, string>> = {
    OverBudget: 'Over with orders',
    Unbudgeted: 'Ordered, no budget',
    NearLimit: 'Near limit with orders',
  };
  return { ...base, label: withOrders[worst] ?? base.label };
}

/** Rows ordered worst first (over budget, unbudgeted, near limit, on track, no activity), then by name. */
export function sortBySeverity<T extends { readonly health: string; readonly name: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      presentHealth(a.health).severity - presentHealth(b.health).severity ||
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

/** How many of some rows are in each state that deserves a look. Rows on track or without activity are not counted. */
export interface AttentionCounts {
  readonly overBudget: number;
  readonly unbudgeted: number;
  readonly nearLimit: number;
  readonly total: number;
}

export function countAttention(rows: readonly { readonly health: string }[]): AttentionCounts {
  let overBudget = 0;
  let unbudgeted = 0;
  let nearLimit = 0;
  for (const row of rows) {
    const health = healthOf(row.health);
    if (health === 'OverBudget') overBudget++;
    else if (health === 'Unbudgeted') unbudgeted++;
    else if (health === 'NearLimit') nearLimit++;
  }
  return { overBudget, unbudgeted, nearLimit, total: overBudget + unbudgeted + nearLimit };
}

/** "1 over budget, 2 near the limit": only the states that are present, worst first. Empty when nothing needs a look. */
export function describeAttention(counts: AttentionCounts): string {
  const parts: string[] = [];
  if (counts.overBudget > 0) parts.push(`${counts.overBudget} over budget`);
  if (counts.unbudgeted > 0) parts.push(`${counts.unbudgeted} unbudgeted`);
  if (counts.nearLimit > 0) parts.push(`${counts.nearLimit} near the limit`);
  return parts.join(', ');
}
