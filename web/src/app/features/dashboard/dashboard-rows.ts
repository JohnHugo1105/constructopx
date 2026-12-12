import { IconName } from '../../shared/ui/icon/icon';
import { ChipTone } from '../../shared/ui/status-chip/status-chip';
import { describeAttention } from '../costing/health';
import { DashboardHealthCounts } from './dashboard.models';

/** The one thing the dashboard leads with. */
export interface LeadFact {
  readonly headline: string;
  readonly detail: string;
  readonly tone: Extract<ChipTone, 'warning' | 'success' | 'neutral'>;
  readonly icon: IconName;
}

/**
 * "2 projects need attention", worked out from the server's count of every project's health (not only the page shown): a project counts when it is over budget, unbudgeted or near its
 * limit. The API judges each project on its whole budget, so when none counts the headline says only what that proves ("no project is
 * over its total budget", never "everything is fine") and points to the project's own breakdown, where a single part can still be over.
 *
 * `forecastOver` is how many projects the work done says will finish over budget (the server's count). It never changes the
 * health above: it adds to the detail when something already needs attention, and on its own it replaces the calm "no project is
 * over" headline, so the headline never reads calmer than a project's Progress tab.
 */
export function leadFact(health: DashboardHealthCounts, forecastOver = 0): LeadFact {
  const counts = {
    overBudget: health.overBudget,
    unbudgeted: health.unbudgeted,
    nearLimit: health.nearLimit,
    total: health.overBudget + health.unbudgeted + health.nearLimit,
  };
  if (counts.total > 0) {
    const detail = describeAttention(counts);
    return {
      headline:
        counts.total === 1
          ? '1 project needs attention'
          : `${counts.total} projects need attention`,
      detail:
        forecastOver > 0 ? `${detail}, ${forecastOver} forecast to finish over budget` : detail,
      tone: 'warning',
      icon: 'warning',
    };
  }
  if (forecastOver > 0) {
    return {
      headline:
        forecastOver === 1
          ? '1 project forecast to finish over budget'
          : `${forecastOver} projects forecast to finish over budget`,
      detail:
        "Spending is running ahead of the work done. Open the project's Progress tab to see why.",
      tone: 'warning',
      icon: 'warning',
    };
  }
  if (health.onTrack > 0) {
    return {
      headline: 'No project is over its total budget',
      detail:
        "This looks at each project's whole budget. Open one to see which parts are close to their limit.",
      tone: 'success',
      icon: 'check-circle',
    };
  }
  return {
    headline: 'Nothing to track yet',
    detail: 'Spending shows here once a project has a budget or a cost.',
    tone: 'neutral',
    icon: 'clock',
  };
}
