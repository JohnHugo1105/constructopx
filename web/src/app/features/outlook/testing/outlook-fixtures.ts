import {
  DivisionOutlook,
  ProjectOutlook,
  ProjectStanding,
  ProjectStandings,
  StandingCounts,
} from '../outlook.models';

// Riverside Residences as the demo company has it, shaped as the API returns it: ₱18.44M budgeted, ₱9.74M spent, ₱4.2M ordered and a third
// of the work done, so it finishes ₱10.84M over.

export function divisionFixture(overrides: Partial<DivisionOutlook> = {}): DivisionOutlook {
  return {
    division: 3,
    name: 'Concrete',
    budgetMinor: 600_000_000,
    actualMinor: 420_000_000,
    earnedMinor: 150_000_000,
    aheadMinor: 270_000_000,
    percentBps: 2500,
    lineCount: 4,
    notUpdatedCount: 0,
    ...overrides,
  };
}

export function outlookFixture(overrides: Partial<ProjectOutlook> = {}): ProjectOutlook {
  return {
    projectId: 'p-river',
    projectName: 'Riverside Residences',
    projectStatus: 'Active',
    basis: 'IncludingVat',
    contractPriceMinor: 4_885_000_000,
    position: {
      budgetMinor: 1_844_400_000,
      actualMinor: 973_760_000,
      remainingMinor: 870_640_000,
      usedBps: 5280,
      health: 'OnTrack',
    },
    commitments: {
      committedMinor: 419_800_000,
      forecastMinor: 1_393_560_000,
      forecastRemainingMinor: 450_840_000,
      forecastHealth: 'OnTrack',
    },
    forecast: {
      estimateAtCompletionMinor: 2_928_329_329,
      overBudgetMinor: 1_083_929_329,
      percentCompleteBps: 3325,
    },
    healthSignal: { health: 'OverBudget', source: 'Forecast', overBudgetMinor: 1_083_929_329 },
    marginAfterActualMinor: 3_911_240_000,
    budgetMarginMinor: 3_040_600_000,
    forecastMarginMinor: 1_956_670_671,
    earnedMinor: 613_263_000,
    percentCompleteBps: 3325,
    plannedPercentBps: 4100,
    progressUpdatedOn: '2026-12-21',
    divisions: [
      divisionFixture(),
      divisionFixture({
        division: 15,
        name: 'Mechanical',
        actualMinor: 100_000_000,
        earnedMinor: 140_000_000,
        aheadMinor: -40_000_000,
      }),
    ],
    ...overrides,
  };
}

/** The same project before anyone recorded progress: nothing says yet where it will finish. */
export function withoutProgress(overrides: Partial<ProjectOutlook> = {}): ProjectOutlook {
  return outlookFixture({
    forecast: null,
    healthSignal: { health: 'OnTrack', source: 'Spent', overBudgetMinor: 0 },
    forecastMarginMinor: null,
    earnedMinor: 0,
    percentCompleteBps: null,
    plannedPercentBps: null,
    progressUpdatedOn: null,
    ...overrides,
  });
}

/** Riverside in the list of every project. */
export function standingFixture(overrides: Partial<ProjectStanding> = {}): ProjectStanding {
  const outlook = outlookFixture();
  return {
    ...outlook.position,
    id: outlook.projectId,
    name: outlook.projectName,
    client: 'Riverside Land Corp.',
    location: 'Cebu City',
    status: 'Active',
    startDate: '2026-05-01',
    targetEndDate: '2027-07-01',
    contractPriceMinor: outlook.contractPriceMinor,
    marginAfterActualMinor: outlook.marginAfterActualMinor,
    budgetMarginMinor: outlook.budgetMarginMinor,
    forecastMarginMinor: outlook.forecastMarginMinor,
    commitments: outlook.commitments,
    progressForecast: outlook.forecast,
    healthSignal: outlook.healthSignal,
    ...overrides,
  };
}

/** A project with a price and nothing budgeted, ordered or spent. */
export function idleStanding(overrides: Partial<ProjectStanding> = {}): ProjectStanding {
  return standingFixture({
    id: 'p-idle',
    name: 'Harbor Warehouse',
    client: 'Harbor Logistics',
    location: null,
    status: 'Planning',
    startDate: '2026-12-03',
    targetEndDate: null,
    contractPriceMinor: 1_200_000_000,
    budgetMinor: 0,
    actualMinor: 0,
    remainingMinor: 0,
    usedBps: null,
    health: 'NoActivity',
    marginAfterActualMinor: null,
    budgetMarginMinor: null,
    forecastMarginMinor: null,
    commitments: null,
    progressForecast: null,
    healthSignal: { health: 'NoActivity', source: 'Spent', overBudgetMinor: 0 },
    ...overrides,
  });
}

export const NOBODY: StandingCounts = {
  overBudget: 0,
  unbudgeted: 0,
  nearLimit: 0,
  onTrack: 0,
  forecastOverBudget: 0,
};

/** One page of projects with the totals of all of them, which the server counts over every page. */
export function standingsFixture(
  projects: readonly ProjectStanding[] = [standingFixture(), idleStanding()],
  totals: Partial<ProjectStandings['totals']> = {},
  overrides: Partial<ProjectStandings> = {},
): ProjectStandings {
  return {
    basis: 'IncludingVat',
    projects,
    totals: {
      projectCount: projects.length,
      budgetMinor: 1_844_400_000,
      actualMinor: 973_760_000,
      remainingMinor: 870_640_000,
      usedBps: 5280,
      health: 'OnTrack',
      commitments: null,
      healthSignal: { health: 'OverBudget', source: 'Forecast', overBudgetMinor: 1_083_929_329 },
      healthCounts: { ...NOBODY, forecastOverBudget: 1 },
      ...totals,
    },
    page: 1,
    pageSize: 25,
    ...overrides,
  };
}
