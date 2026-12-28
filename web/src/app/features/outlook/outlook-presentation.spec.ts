import { ProjectOutlook } from './outlook.models';
import {
  OutlookContext,
  isOnBudget,
  presentOutlook,
  presentStanding,
} from './outlook-presentation';
import {
  divisionFixture,
  idleStanding,
  outlookFixture,
  standingFixture,
  withoutProgress,
} from './testing/outlook-fixtures';

const position = (budgetMinor: number, actualMinor: number) => ({
  budgetMinor,
  actualMinor,
  remainingMinor: budgetMinor - actualMinor,
  usedBps: budgetMinor > 0 ? Math.round((actualMinor / budgetMinor) * 10_000) : null,
  health: 'OnTrack' as const,
});
const forecast = (estimateAtCompletionMinor: number, budgetMinor = 1_844_400_000) => ({
  estimateAtCompletionMinor,
  overBudgetMinor: estimateAtCompletionMinor - budgetMinor,
  percentCompleteBps: 3325,
});

/** Someone who may do everything, on a page of the project's own. */
const context = (overrides: Partial<OutlookContext> = {}): OutlookContext => ({
  currency: 'PHP',
  named: false,
  canWriteBudget: true,
  canReadProgress: true,
  canWriteProgress: true,
  ...overrides,
});
const rulerOf = (outlook: ProjectOutlook) => presentOutlook(outlook, context()).ruler;

/** ₱900K spent and ₱300K ordered on a budget of ₱1M, so the server's verdict rests on the orders, whatever the pace of the work says. */
const tooMuchOrdered = (overrides: Partial<ProjectOutlook> = {}) =>
  outlookFixture({
    position: position(100_000_000, 90_000_000),
    commitments: {
      committedMinor: 30_000_000,
      forecastMinor: 120_000_000,
      forecastRemainingMinor: -20_000_000,
      forecastHealth: 'OverBudget',
    },
    forecast: forecast(95_000_000, 100_000_000),
    healthSignal: { health: 'OverBudget', source: 'Committed', overBudgetMinor: 20_000_000 },
    ...overrides,
  });

describe('isOnBudget', () => {
  it('takes less than half a percent under the budget as on it, and nothing over it', () => {
    expect(isOnBudget(0, 100_000)).toBe(true);
    expect(isOnBudget(-499, 100_000)).toBe(true);
    expect(isOnBudget(-500, 100_000)).toBe(false);
    // The server counts a project as over from the first centavo, so the page does too.
    expect(isOnBudget(1, 100_000)).toBe(false);
    expect(isOnBudget(0, 0)).toBe(false);
  });
});

describe('the cost ruler', () => {
  it('lays spent, ordered, free, over and margin end to end, from zero to the contract price', () => {
    const ruler = rulerOf(outlookFixture())!;

    expect(ruler.max).toBe(4_885_000_000);
    expect(ruler.parts.map((part) => [part.name, part.fill, part.text])).toEqual([
      ['Spent', 'solid', '₱9.74M'],
      ['Ordered, not billed', 'soft', '₱4.2M'],
      ['Budget still free', 'faint', '₱4.51M'],
      ['Likely over budget', 'hatched', '₱10.84M'],
      ['Margin you would keep', 'open', '₱19.57M'],
    ]);
    expect(ruler.parts.reduce((sum, part) => sum + part.length, 0)).toBe(ruler.max);
  });

  it('gives the exact amount behind every shortened one', () => {
    const ruler = rulerOf(outlookFixture())!;

    expect(ruler.parts[0]!.note).toContain('₱9,737,600.00');
    expect(ruler.parts[3]!.note).toContain('₱29,283,293.29');
    expect(ruler.parts[4]!.note).toContain('₱48,850,000.00');
  });

  it('marks the budget, the likely finish and the price, and draws the distance between the first two', () => {
    const ruler = rulerOf(outlookFixture())!;

    expect(ruler.marks).toEqual([
      { at: 1_844_400_000, name: 'Budget', text: '₱18.44M' },
      { at: 2_928_329_329, name: 'Likely finish', text: '₱29.28M', over: true },
      { at: 4_885_000_000, name: 'Contract price', text: '₱48.85M' },
    ]);
    expect(ruler.distance).toEqual({
      from: 1_844_400_000,
      to: 2_928_329_329,
      text: '₱10.84M over',
    });
  });

  it('says the whole ruler in one sentence, with exact amounts', () => {
    expect(rulerOf(outlookFixture())!.label).toBe(
      'Spent ₱9,737,600, ordered but not billed ₱4,198,000, budget ₱18,444,000, likely finish ₱29,283,293.29, contract price ₱48,850,000.',
    );
  });

  it('measures the other way when the project finishes under its budget', () => {
    const ruler = rulerOf(outlookFixture({ forecast: forecast(1_600_000_000) }))!;

    expect(ruler.distance).toEqual({
      from: 1_600_000_000,
      to: 1_844_400_000,
      text: '₱2.44M under',
    });
    expect(ruler.parts.map((part) => part.fill)).not.toContain('hatched');
    expect(ruler.marks.some((mark) => mark.over)).toBe(false);
  });

  it('draws no gap and no second mark for a project that is on budget', () => {
    const ruler = rulerOf(outlookFixture({ forecast: forecast(1_840_000_000) }))!;

    expect(ruler.distance).toBeNull();
    expect(ruler.marks.map((mark) => mark.name)).toEqual(['Budget', 'Contract price']);
  });

  it('shows the margin on the budget while nobody has recorded progress', () => {
    const ruler = rulerOf(withoutProgress())!;

    expect(ruler.parts.at(-1)).toMatchObject({ name: 'Margin on budget', text: '₱30.41M' });
    expect(ruler.marks.map((mark) => mark.name)).toEqual(['Budget', 'Contract price']);
  });

  it('leaves the contract price off a ruler without VAT: the price includes it, the other amounts do not', () => {
    const ruler = rulerOf(outlookFixture({ basis: 'ExcludingVat' }))!;

    expect(ruler.max).toBe(2_928_329_329);
    expect(ruler.marks.map((mark) => mark.name)).toEqual(['Budget', 'Likely finish']);
    expect(ruler.parts.map((part) => part.fill)).not.toContain('open');
  });

  it('has nothing to measure while nothing is budgeted, ordered or spent', () => {
    const idle = outlookFixture({ position: position(0, 0), commitments: null, forecast: null });

    expect(rulerOf(idle)).toBeNull();
  });

  it('measures to what is spent and ordered when that already breaks the budget', () => {
    const ruler = rulerOf(tooMuchOrdered())!;

    expect(ruler.marks.map((mark) => [mark.name, mark.text, mark.over])).toEqual([
      ['Budget', '₱1M', undefined],
      ['With orders', '₱1.2M', true],
      ['Contract price', '₱48.85M', undefined],
    ]);
    expect(ruler.distance?.text).toBe('₱200K over');
    // The orders themselves reach past the budget, so nothing is hatched, and no margin is promised.
    expect(ruler.parts.map((part) => [part.name, part.fill, part.text])).toEqual([
      ['Spent', 'solid', '₱900K'],
      ['Ordered, not billed', 'soft', '₱300K'],
      ['Left of the contract price', 'open', '₱47.65M'],
    ]);
    expect(ruler.label).toContain('spent and ordered ₱1,200,000');
  });

  it('ends a finished project at what it cost, with nothing likely about it', () => {
    const ruler = rulerOf(outlookFixture({ projectStatus: 'Completed', commitments: null }))!;

    expect(ruler.marks.map((mark) => mark.name)).toEqual([
      'Budget',
      'Final cost',
      'Contract price',
    ]);
    expect(ruler.distance?.text).toBe('₱8.71M under');
    expect(ruler.parts.map((part) => [part.name, part.text])).toEqual([
      ['Spent', '₱9.74M'],
      ['Budget not used', '₱8.71M'],
      ['Margin kept', '₱39.11M'],
    ]);
    expect(ruler.label).not.toContain('likely');
  });

  it('draws no price for a contract price of zero, which is what people type while there is none', () => {
    const ruler = rulerOf(
      outlookFixture({ contractPriceMinor: 0, forecastMarginMinor: -2_928_329_329 }),
    )!;

    expect(ruler.max).toBe(2_928_329_329);
    expect(ruler.marks.map((mark) => mark.name)).toEqual(['Budget', 'Likely finish']);
    expect(ruler.parts.map((part) => part.fill)).not.toContain('open');
    expect(ruler.label).not.toContain('contract price');
  });
});

describe('presentOutlook: where the project will finish', () => {
  const titleOf = (outlook: Parameters<typeof presentOutlook>[0]) =>
    presentOutlook(outlook, context()).title;

  it.each([
    [2_928_329_329, 'On course to finish ₱10.84M over budget'],
    [1_600_000_000, 'On course to finish ₱2.44M under budget'],
    [1_844_400_000, 'On course to finish on budget'],
    [1_840_000_000, 'On course to finish on budget'],
    [1_845_000_000, 'On course to finish ₱6,000 over budget'],
    [1_844_400_001, 'On course to finish ₱0.01 over budget'],
  ])('reads a likely finish of %d as "%s"', (finish, title) => {
    expect(titleOf(outlookFixture({ forecast: forecast(finish) }))).toBe(title);
  });

  it('says what is known while no progress is recorded', () => {
    expect(titleOf(withoutProgress())).toBe('₱9.74M spent of a ₱18.44M budget');
    expect(
      titleOf(withoutProgress({ position: position(1_844_400_000, 0), commitments: null })),
    ).toBe('₱18.44M budgeted, nothing spent yet');
    expect(titleOf(withoutProgress({ position: position(100_000_000, 130_000_000) }))).toBe(
      '₱300K over budget already',
    );
  });

  it("follows the server's verdict when the orders break the budget, though the pace of the work alone would not", () => {
    const view = presentOutlook(tooMuchOrdered(), context());

    expect(view.title).toBe('What is spent and ordered is ₱200K over budget');
    expect(view.detail).toBe('₱900K is spent and ₱300K ordered against a budget of ₱1M.');
    // What would be left of the price is not known: the work itself is not finished.
    expect(view.margin).toBe('');
    expect(view.why).toEqual({
      point: 'More is ordered than the budget has left.',
      rest: '₱300K is ordered and not billed yet, with ₱100K of the budget unspent.',
    });
    expect(view.step).toEqual({ label: 'See the budget', page: 'budget' });

    // The same words before anyone has recorded progress, and for a finished project with an order still open.
    expect(titleOf(tooMuchOrdered({ forecast: null }))).toBe(view.title);
    expect(titleOf(tooMuchOrdered({ projectStatus: 'Completed' }))).toBe(view.title);
  });

  it('says there is no budget rather than comparing with nothing', () => {
    expect(titleOf(withoutProgress({ position: position(0, 0), commitments: null }))).toBe(
      'No budget yet',
    );
    expect(titleOf(withoutProgress({ position: position(0, 45_000_000) }))).toBe(
      '₱450K spent with no budget set',
    );
    expect(titleOf(withoutProgress({ position: position(0, 0) }))).toBe(
      '₱4.2M ordered with no budget set',
    );
  });

  it('says with or without VAT only beside an amount', () => {
    const strip = (actualMinor: number) =>
      presentOutlook(
        withoutProgress({
          position: position(0, actualMinor),
          commitments: null,
          progressUpdatedOn: null,
        }),
        context(),
      ).strip;

    expect(strip(0)).toEqual([]);
    expect(strip(45_000_000)).toEqual(['With VAT']);
  });

  it('looks back once the project is finished: what it cost, not where it is heading', () => {
    expect(titleOf(outlookFixture({ projectStatus: 'Completed' }))).toBe(
      'Finished ₱8.71M under budget',
    );
    expect(
      titleOf(
        outlookFixture({ projectStatus: 'Archived', position: position(100_000_000, 130_000_000) }),
      ),
    ).toBe('Finished ₱300K over budget');
    expect(
      titleOf(
        outlookFixture({ projectStatus: 'Completed', position: position(100_000_000, 99_800_000) }),
      ),
    ).toBe('Finished on budget');

    const view = presentOutlook(outlookFixture({ projectStatus: 'Completed' }), context());
    expect(view.detail).toBe('It cost ₱9.74M against a budget of ₱18.44M.');
    expect(view.margin).toBe('You keep ₱39.11M of the contract price.');
    // How far the work is, and what to do about it, are questions of a project that is still going on.
    expect(view.strip).toEqual(['With VAT']);
    expect(view.why).toBeNull();
    expect(view.step).toEqual({ label: 'See the budget', page: 'budget' });
  });

  it('says what is left of the contract price, in one sentence', () => {
    const marginOf = (outlook: Parameters<typeof presentOutlook>[0]) =>
      presentOutlook(outlook, context()).margin;

    expect(marginOf(outlookFixture())).toBe('You would still keep ₱19.57M of the contract price.');
    expect(marginOf(withoutProgress())).toBe(
      'If it stays on budget you keep ₱30.41M of the contract price.',
    );
    expect(marginOf(outlookFixture({ forecastMarginMinor: -50_000_000 }))).toBe(
      'That is ₱500K more than the contract price.',
    );
    expect(marginOf(outlookFixture({ forecastMarginMinor: null }))).toBe('');
    expect(
      marginOf(outlookFixture({ contractPriceMinor: 0, forecastMarginMinor: -2_928_329_329 })),
    ).toBe('');
  });

  it('names the project and leaves out the date of the progress on a page that is not its own', () => {
    expect(presentOutlook(outlookFixture(), context()).strip).toEqual([
      '33% built, 41% planned',
      'Progress from 21 Dec 2026',
      'With VAT',
    ]);
    expect(presentOutlook(outlookFixture(), context({ named: true })).strip).toEqual([
      'Riverside Residences',
      '33% built, 41% planned',
      'With VAT',
    ]);
    expect(presentOutlook(withoutProgress({ basis: 'ExcludingVat' }), context()).strip).toEqual([
      'Before VAT',
    ]);
  });
});

describe('presentOutlook: why, and the one thing to do', () => {
  it('names the division whose costs are furthest ahead of its work', () => {
    const view = presentOutlook(outlookFixture(), context());

    expect(view.why).toEqual({
      point: 'Concrete costs are ahead of the work.',
      rest: '₱4.2M spent for ₱1.5M of recorded work.',
    });
    expect(view.step).toEqual({ label: 'See the costs', page: 'costs' });
  });

  it('asks for progress first when the division has none, because the figure may then read too high', () => {
    const unassigned = divisionFixture({
      division: null,
      name: 'Not yet assigned to a division',
      actualMinor: 184_800_000,
      earnedMinor: 0,
      aheadMinor: 184_800_000,
    });
    const view = presentOutlook(outlookFixture({ divisions: [unassigned] }), context());

    expect(view.why).toEqual({
      point: '₱1.85M is spent on work with no division, and no progress is recorded for it.',
      rest: 'Until it is, this figure may read too high.',
    });
    expect(view.step).toEqual({ label: 'Update progress', page: 'progress' });
  });

  it('says costs are in step when the project is not heading over its budget', () => {
    const view = presentOutlook(outlookFixture({ forecast: forecast(1_840_000_000) }), context());

    expect(view.why!.point).toBe('Costs are in step with the work recorded.');
    expect(view.step).toEqual({ label: 'See the budget', page: 'budget' });
  });

  it('offers only what the person may do about missing progress', () => {
    const stepFor = (overrides: Partial<OutlookContext>) =>
      presentOutlook(withoutProgress(), context(overrides));

    expect(stepFor({}).step.label).toBe('Update progress');
    expect(stepFor({ canWriteProgress: false }).step.label).toBe('See the progress');
    const reader = stepFor({ canReadProgress: false, canWriteProgress: false });
    expect(reader.step.label).toBe('See the budget');
    // Someone who can't open progress is not told to record it.
    expect(reader.why).toBeNull();
  });

  it('sends a project without a budget to the budget, worded by what the person may do there', () => {
    const bare = withoutProgress({ position: position(0, 0), commitments: null });

    expect(presentOutlook(bare, context()).step).toEqual({
      label: 'Set the budget',
      page: 'budget',
    });
    expect(presentOutlook(bare, context({ canWriteBudget: false })).step).toEqual({
      label: 'See the budget',
      page: 'budget',
    });
  });
});

describe('presentStanding: a project in the list', () => {
  it('gives the five figures people compare projects by', () => {
    const view = presentStanding(standingFixture(), 'IncludingVat', 'PHP');

    expect(view.facts).toEqual([
      { name: 'Budget', text: '₱18.44M' },
      { name: 'Spent', text: '₱9.74M' },
      { name: 'Likely finish', text: '₱29.28M' },
      { name: 'Contract price', text: '₱48.85M' },
      { name: 'Work done', text: '33%' },
    ]);
    expect(view.ruler).not.toBeNull();
  });

  it('says how a finished project ended, and what the orders make of one they break', () => {
    const finished = presentStanding(
      standingFixture({ status: 'Completed' }),
      'IncludingVat',
      'PHP',
    );
    expect(finished.facts[2]).toEqual({ name: 'Finished', text: '₱8.71M under' });
    expect(finished.ruler!.marks.map((mark) => mark.name)).not.toContain('Likely finish');

    const { commitments, healthSignal } = tooMuchOrdered();
    const ordered = presentStanding(
      standingFixture({ ...position(100_000_000, 90_000_000), commitments, healthSignal }),
      'IncludingVat',
      'PHP',
    );
    expect(ordered.facts[2]).toEqual({ name: 'With orders', text: '₱1.2M' });
  });

  it('says what is not known in words, never as a zero', () => {
    const view = presentStanding(
      standingFixture({ progressForecast: null, contractPriceMinor: null, budgetMinor: 0 }),
      'IncludingVat',
      'PHP',
    );

    expect(view.facts.map((fact) => fact.text)).toEqual([
      'Not set',
      '₱9.74M',
      'Not known yet',
      'Not set',
      'Not recorded',
    ]);
  });

  it('does not speak of the work in a company that records no progress', () => {
    const view = presentStanding(
      standingFixture({ progressForecast: null, commitments: null }),
      'IncludingVat',
      'PHP',
      false,
    );

    expect(view.facts.map((fact) => fact.name)).toEqual(['Budget', 'Spent', 'Contract price']);
  });

  it('shows one quiet line for a project with nothing budgeted or spent, not a row of zeros', () => {
    const view = presentStanding(idleStanding(), 'IncludingVat', 'PHP');

    expect(view.ruler).toBeNull();
    expect(view.facts).toEqual([]);
    expect(view.words).toBe('The contract is ₱12M. No budget yet, so there is nothing to compare.');
    for (const contractPriceMinor of [null, 0])
      expect(
        presentStanding(idleStanding({ contractPriceMinor }), 'IncludingVat', 'PHP').words,
      ).toBe('No budget yet, so there is nothing to compare.');
    expect(
      presentStanding(
        idleStanding({ status: 'Completed', contractPriceMinor: null }),
        'IncludingVat',
        'PHP',
      ).words,
    ).toBe('It had no budget, so there is nothing to compare.');
  });
});
