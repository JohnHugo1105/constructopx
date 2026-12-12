import {
  CommitmentPosition,
  Health,
  ProgressForecast,
  HealthSignal,
  VarianceBasis,
} from '../costing/costing.models';
import { ProjectStatus } from '../projects/projects.models';

// The dashboard report (`GET /api/reports/dashboard`, docs/api/costing.md). Budget and spent are compared on the basis the
// company chose; the margins always use amounts with VAT because the contract price includes VAT.

/** One project's budget against what it has spent. */
export interface DashboardRow {
  readonly id: string;
  readonly name: string;
  readonly status: ProjectStatus;
  readonly contractPriceMinor: number | null;
  readonly budgetMinor: number;
  readonly actualMinor: number;
  /** Budget minus spent: negative means over budget. */
  readonly remainingMinor: number;
  /** Basis points (10,000 is 100%); null when nothing is budgeted. */
  readonly usedBps: number | null;
  readonly health: Health;
  /** Contract price minus what is spent, or null when the project has no contract price. */
  readonly marginAfterActualMinor: number | null;
  readonly budgetMarginMinor: number | null;
  /** What is promised but not yet invoiced, and the forecast it gives; absent when nothing is committed. */
  readonly commitments?: CommitmentPosition | null;
  /** Where the work done says the project will finish; absent until progress is recorded. Separate from `health`. */
  readonly progressForecast?: ProgressForecast | null;
  /** The health chip's verdict: the worst of spent, committed and forecast. Falls back to `health` when absent. */
  readonly healthSignal?: HealthSignal | null;
}

/** The overall row: it adds up every project in the list. */
export interface DashboardTotals {
  readonly projectCount: number;
  readonly contractPriceMinor: number | null;
  readonly budgetMinor: number;
  readonly actualMinor: number;
  readonly remainingMinor: number;
  readonly usedBps: number | null;
  readonly health: Health;
  readonly marginAfterActualMinor: number | null;
  readonly budgetMarginMinor: number | null;
  readonly commitments?: CommitmentPosition | null;
  readonly healthSignal?: HealthSignal | null;
  /** How many of the listed projects are forecast to finish over budget; 0 or absent when none is. */
  readonly forecastOverBudgetCount?: number;
  /** Over every project in the list: the headline and the "needs attention" count never depend on the page. */
  readonly healthCounts: DashboardHealthCounts;
}

/** How many of every project in the list (not only this page) are in each budget state. */
export interface DashboardHealthCounts {
  readonly overBudget: number;
  readonly unbudgeted: number;
  readonly nearLimit: number;
  readonly onTrack: number;
  /** Projects forecast over budget from commitments or progress whose spending is still within budget. */
  readonly forecastOverBudget?: number;
}

export interface Dashboard {
  readonly basis: VarianceBasis;
  /** One page of the projects, worst first (the server sorts them). */
  readonly projects: readonly DashboardRow[];
  /** Adds up every project in the list, not only this page. */
  readonly totals: DashboardTotals;
  readonly page: number;
  readonly pageSize: number;
}
