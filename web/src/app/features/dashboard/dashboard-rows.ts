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
 * The API counts all projects across pages. Its current counts are exclusive. Earlier responses
 * include progress forecasts that may overlap spending alerts, so those only supplement the detail.
 */
export function leadFact(health: DashboardHealthCounts, progressForecastOver = 0): LeadFact {
  const counts = {
    overBudget: health.overBudget,
    unbudgeted: health.unbudgeted,
    nearLimit: health.nearLimit,
    total: health.overBudget + health.unbudgeted + health.nearLimit,
  };
  const forecastOver = health.forecastOverBudget ?? progressForecastOver;
  const forecastDetail = forecastOver > 0 ? `${forecastOver} forecast to finish over budget` : '';
  const forecastCause = health.forecastOverBudget === undefined
    ? "Spending is running ahead of the work done. Open the project's Progress tab to see why."
    : 'Open the project to check its open commitments and spending against the work done.';
  if (counts.total > 0) {
    const total = counts.total + (health.forecastOverBudget ?? 0);
    const detail = [describeAttention(counts), forecastDetail].filter(Boolean).join(', ');
    return {
      headline:
        total === 1
          ? '1 project needs attention'
          : `${total} projects need attention`,
      detail: health.forecastOverBudget && forecastOver > 0 ? `${detail}. ${forecastCause}` : detail,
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
      detail: forecastCause,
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
