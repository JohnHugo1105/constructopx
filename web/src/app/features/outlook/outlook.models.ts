import {
  CommitmentPosition,
  Figures,
  HealthSignal,
  ProgressForecast,
  VarianceBasis,
} from '../costing/costing.models';
import { ProjectStatus } from '../projects/projects.models';

// Where projects will finish and why (`GET /api/projects/{id}/outlook`, `GET /api/reports/outlook` and `GET /api/reports/dashboard`,
// docs/api/costing.md). Budget and spent are compared on the basis the company chose; margins always use amounts with VAT, because the
// contract price includes it.

/** One division's spending beside the value of the work it paid for. */
export interface DivisionOutlook {
  /** Null for costs that are in no division. */
  readonly division: number | null;
  readonly name: string;
  readonly budgetMinor: number;
  readonly actualMinor: number;
  /** What the work done is worth; null when the company does not record progress. */
  readonly earnedMinor: number | null;
  /** Spent minus earned: positive when more is spent than the recorded work is worth. */
  readonly aheadMinor: number | null;
  readonly percentBps: number | null;
  readonly lineCount: number;
  /** How many of its budget lines nobody has recorded progress on. */
  readonly notUpdatedCount: number;
}

export interface ProjectOutlook {
  readonly projectId: string;
  readonly projectName: string;
  readonly projectStatus: ProjectStatus;
  readonly basis: VarianceBasis;
  readonly contractPriceMinor: number | null;
  readonly position: Figures;
  readonly commitments: CommitmentPosition | null;
  /** Null until progress is recorded. */
  readonly forecast: ProgressForecast | null;
  readonly healthSignal: HealthSignal | null;
  readonly marginAfterActualMinor: number | null;
  readonly budgetMarginMinor: number | null;
  /** Contract price minus the forecast, with VAT; null without a price or a forecast. */
  readonly forecastMarginMinor: number | null;
  /** What all the recorded work is worth; null when the company does not record progress. */
  readonly earnedMinor: number | null;
  readonly percentCompleteBps: number | null;
  readonly plannedPercentBps: number | null;
  readonly progressUpdatedOn: string | null;
  /** The division whose spending is furthest ahead of its work comes first. */
  readonly divisions: readonly DivisionOutlook[];
}

/** One project in the list of all of them: its budget, what is spent and ordered, and where it will finish. */
export interface ProjectStanding extends Figures {
  readonly id: string;
  readonly name: string;
  readonly client: string | null;
  readonly location: string | null;
  readonly status: ProjectStatus;
  readonly startDate: string;
  readonly targetEndDate: string | null;
  readonly contractPriceMinor: number | null;
  readonly marginAfterActualMinor: number | null;
  readonly budgetMarginMinor: number | null;
  readonly forecastMarginMinor: number | null;
  readonly commitments: CommitmentPosition | null;
  /** Null until progress is recorded. */
  readonly progressForecast: ProgressForecast | null;
  /** The worst of what is spent, ordered and forecast. */
  readonly healthSignal: HealthSignal | null;
}

/** How many of every project in the list (not only this page) are in each state. A project is counted once. */
export interface StandingCounts {
  readonly overBudget: number;
  readonly unbudgeted: number;
  readonly nearLimit: number;
  readonly onTrack: number;
  /** Over budget once orders are billed or at the pace of the work, with spending still inside the budget. */
  readonly forecastOverBudget: number;
}

export interface StandingTotals extends Figures {
  readonly projectCount: number;
  readonly commitments: CommitmentPosition | null;
  readonly healthSignal: HealthSignal | null;
  readonly healthCounts: StandingCounts;
}

export interface ProjectStandings {
  readonly basis: VarianceBasis;
  /** One page, the ones that need a look first (the server sorts them). */
  readonly projects: readonly ProjectStanding[];
  /** Every project in the list, not only this page. */
  readonly totals: StandingTotals;
  readonly page: number;
  readonly pageSize: number;
}

export interface CompanyOutlook {
  /** Projects still going on: neither completed nor archived. */
  readonly projectCount: number;
  /** How many of them are over budget, forecast to be, without a budget or near the limit. */
  readonly attentionCount: number;
  /** The one that needs a look first; a completed one only when no other is left. */
  readonly project: ProjectOutlook | null;
}
