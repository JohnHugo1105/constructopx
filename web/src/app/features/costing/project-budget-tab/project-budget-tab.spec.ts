import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../../core/api/api-error';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { Viewport } from '../../../shared/ui/viewport/viewport';
import { buttonNamed, settle, text, texts, type } from '../../../testing/dom';
import { VIEWER_PERMISSIONS, signInForTest } from '../../../testing/session-fixture';
import { ProjectContext } from '../../projects/project-context';
import { ProjectsApi } from '../../projects/projects-api';
import { Project } from '../../projects/projects.models';
import { CostingApi } from '../costing-api';
import { BudgetLine, CostSummary, TotaledPage } from '../costing.models';
import {
  PROJECT_ID,
  SUB_PROJECT_ID,
  budgetLineFixture,
  pageWithTotals,
  projectFixture,
  referenceFixture,
  summaryFixture,
} from '../testing/costing-fixtures';
import { ProjectBudgetTab } from './project-budget-tab';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

interface Options {
  readonly url?: string;
  readonly project?: Project;
  readonly permissions?: readonly string[];
  readonly summary?: CostSummary;
  readonly lines?: TotaledPage<BudgetLine>;
  readonly tablet?: boolean;
  readonly api?: Record<string, Mock<Call>>;
}

async function open(options: Options = {}) {
  const lines =
    options.lines ??
    pageWithTotals([
      budgetLineFixture(),
      budgetLineFixture({
        id: 'bl-2',
        description: 'Deformed bars',
        wbsCode: '3200',
        subScope: 'Concrete Reinforcement',
        unit: 'kg',
        quantity: 42000,
        unitCostMinor: 5200,
      }),
    ]);
  const api = {
    reference: stub(() => of(referenceFixture())),
    costSummary: stub(() => of(options.summary ?? summaryFixture())),
    listBudgetLines: stub(() => of(lines)),
    ...options.api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'projects/:id/budget', component: ProjectBudgetTab }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: ProjectsApi, useValue: {} },
      { provide: CostingApi, useValue: api },
      {
        provide: Viewport,
        useValue: { isTablet: signal(options.tablet ?? true), isDesktop: signal(true) },
      },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {},
  );
  TestBed.inject(ProjectContext).replace(options.project ?? projectFixture());
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? `/projects/${PROJECT_ID}/budget`, ProjectBudgetTab);
  await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    api,
    router: TestBed.inject(Router),
  };
}

const READER = [Permission.projectsRead, Permission.costsRead];
const WRITER = [Permission.projectsRead, Permission.costsRead, Permission.costsWrite];
const buttonLabels = (root: HTMLElement) => texts(root, 'button, a[appButton]');
/** The whole project's row under the divisions. */
const whole = (root: HTMLElement) => texts(root, 'app-cost-breakdown tfoot :is(th, td)');
const lineRows = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('app-budget-lines-list button.list-row'));
/** Opens a budget line, and returns the panel that shows everything on record about it. */
async function openLine(harness: RouterTestingHarness, root: HTMLElement, description: string) {
  lineRows(root)
    .find((row) => row.textContent?.includes(description))!
    .click();
  await settle(harness.fixture);
  return root.querySelector<HTMLElement>('app-line-panel')!;
}
const lastFilters = (api: Record<string, Mock<Call>>) =>
  api['listBudgetLines']!.mock.calls.at(-1)![1] as Record<string, unknown>;

describe('ProjectBudgetTab: where the project stands', () => {
  it('ends the divisions with the whole project and its one verdict, and says the VAT basis in one line', async () => {
    const { root } = await open();

    expect(whole(root)).toEqual([
      'Whole project',
      '₱17,910,000.00',
      '₱7,210,000.00',
      '₱10,700,000.00',
      'On track',
    ]);
    expect(text(root, '#breakdown-heading + p')).toBe('Amounts include VAT');
  });

  it('keeps the margins the server worked out one tap away, with the answer already showing', async () => {
    const { root } = await open();

    expect(text(root, '.fold__answer')).toBe('₱30,590,000.00 if it finishes on budget');
    expect(texts(root, '.fold .sum-list > div')).toEqual([
      'If it finishes on budget₱30,590,000.00',
      'Contract price less what is spent so far₱41,290,000.00',
    ]);
    expect(text(root, '.fold__body p')).toBe(
      'The second is not a profit figure: it ignores how much work is done.',
    );
  });

  it('states the other VAT basis, and says margins still use amounts with VAT', async () => {
    const { root } = await open({ summary: summaryFixture({ basis: 'ExcludingVat' }) });

    expect(text(root, '#breakdown-heading + p')).toBe('Amounts exclude VAT');
    expect(text(root, '.fold__body p')).toContain('Both use amounts with VAT');
  });

  it('shows no margins when the project has no contract price', async () => {
    const { root } = await open({
      summary: summaryFixture({
        contractPriceMinor: null,
        marginAfterActualMinor: null,
        budgetMarginMinor: null,
      }),
    });

    expect(root.querySelector('.fold')).toBeNull();
    expect(root.textContent).not.toContain('contract price');
  });

  it('shows how far over budget in words when the project is over', async () => {
    const { root } = await open({
      summary: summaryFixture({
        position: {
          budgetMinor: 1000,
          actualMinor: 1500,
          remainingMinor: -500,
          usedBps: 15000,
          health: 'OverBudget',
        },
      }),
    });

    expect(whole(root).slice(3)).toEqual(['Over by ₱5.00', 'Over budget']);
  });

  it('never says a project is on track when the work done says it will end over the budget', async () => {
    // The demo's Riverside Residences: spent is well inside the budget, the forecast is not.
    const { root } = await open({
      summary: summaryFixture({
        healthSignal: { health: 'OverBudget', source: 'Forecast', overBudgetMinor: 1104091296 },
      }),
    });

    expect(whole(root).at(-1)).toBe('Likely ₱11.04M over budget');
    expect(whole(root)).not.toContain('On track');
  });

  it('adds what is ordered to each division, and counts it before saying what is left', async () => {
    const base = summaryFixture();
    const [mechanical, concrete, finishes] = base.byDivision;
    const { root } = await open({
      summary: summaryFixture({
        commitments: {
          committedMinor: 250000000,
          forecastMinor: 971000000,
          forecastRemainingMinor: 820000000,
          forecastHealth: 'OnTrack',
        },
        byDivision: [
          mechanical!,
          {
            ...concrete!,
            committedMinor: 250000000,
            forecastRemainingMinor: -21400000,
            forecastHealth: 'OverBudget',
          },
          finishes!,
        ],
      }),
    });

    expect(texts(root, 'app-cost-breakdown thead th')).toEqual([
      'Division',
      'Budget',
      'Spent',
      'Ordered',
      'Left',
      'State',
    ]);
    const row = root.querySelectorAll('app-cost-breakdown tbody')[1]!.querySelector('tr')!;
    expect(texts(row, 'td')).toEqual([
      '₱8,064,000.00',
      '₱5,778,000.00',
      '₱2,500,000.00',
      'Over by ₱214,000.00',
      'Over with orders',
    ]);
    expect(whole(root).slice(1, 5)).toEqual([
      '₱17,910,000.00',
      '₱7,210,000.00',
      '₱2,500,000.00',
      '₱8,200,000.00',
    ]);
  });
});

describe('ProjectBudgetTab: where the money goes', () => {
  it('opens the divisions that have something over budget, unbudgeted or near the limit and folds the rest', async () => {
    const { root } = await open();

    const groups = Array.from(
      root.querySelectorAll('tbody.breakdown__body, app-cost-breakdown tbody'),
    );
    expect(groups).toHaveLength(3);
    expect(groups.map((group) => group.querySelectorAll('tr').length)).toEqual([3, 3, 1]);

    const expanders = Array.from(
      root.querySelectorAll<HTMLButtonElement>('app-cost-breakdown .expander'),
    );
    expect(expanders.map((item) => item.getAttribute('aria-expanded'))).toEqual([
      'true',
      'true',
      'false',
    ]);
  });

  it('names every problem in words and with an icon, never colour alone', async () => {
    const { root } = await open();

    const rows = Array.from(root.querySelectorAll('app-cost-breakdown tr'));
    const status = (name: string) =>
      text(
        rows.find((row) => row.textContent?.includes(name))!,
        'app-status-chip',
      );
    expect(status('Cast-In-Place Concrete')).toBe('Over budget');
    expect(status('Concrete Reinforcement')).toBe('Near limit');
    expect(status('Process Piping')).toBe('No budget');
    expect(
      root.querySelectorAll('app-cost-breakdown app-status-chip app-icon').length,
    ).toBeGreaterThan(5);
    // The division says what is wrong inside it, for when it is folded.
    expect(texts(root, '.breakdown__attention')).toEqual([
      '1 unbudgeted',
      '1 over budget, 1 near the limit',
    ]);
    expect(text(root, 'app-cost-breakdown')).toContain('No budget was set for this.');
    expect(text(root, 'app-cost-breakdown')).toContain('Over by ₱180,750.00');
  });

  it('opens and folds a division when asked, and tells assistive technology which it is', async () => {
    const { harness, root } = await open();
    const finishes = Array.from(
      root.querySelectorAll<HTMLButtonElement>('app-cost-breakdown .expander'),
    ).find((item) => item.textContent?.includes('Finishes'))!;

    expect(root.textContent).not.toContain('Code 9300');
    finishes.click();
    await settle(harness.fixture);
    expect(finishes.getAttribute('aria-expanded')).toBe('true');
    expect(root.textContent).toContain('Code 9300');

    finishes.click();
    await settle(harness.fixture);
    expect(finishes.getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).not.toContain('Code 9300');
  });

  it('keeps sub-project and type behind a segmented control, and offers only the views that mean something', async () => {
    const { harness, root } = await open();

    expect(texts(root, 'app-segmented-control button')).toEqual(['Division', 'Type']);
    buttonNamed(root, 'Type').click();
    await settle(harness.fixture);

    const names = texts(root, 'app-cost-breakdown tbody th[scope="row"]');
    expect(names).toEqual(['Equipment', 'Material']);
    expect(texts(root, 'app-cost-breakdown tbody app-status-chip')).toEqual([
      'No budget',
      'On track',
    ]);
    expect(
      root.querySelector('app-segmented-control [aria-pressed="true"]')?.textContent?.trim(),
    ).toBe('Type');
  });

  it('calls nothing "left" by type while orders exist, because it cannot say whose they are', async () => {
    const commitments = {
      committedMinor: 250000000,
      forecastMinor: 971000000,
      forecastRemainingMinor: 820000000,
      forecastHealth: 'OnTrack' as const,
    };
    const { harness, root } = await open({
      tablet: false,
      summary: summaryFixture({ commitments }),
    });
    buttonNamed(root, 'Type').click();
    await settle(harness.fixture);

    const words = texts(root, 'app-cost-breakdown .part__left');
    expect(words.at(-1)).toBe('₱10,700,000.00 of ₱17,910,000.00 not spent yet');
    expect(words.filter((line) => line.includes('left'))).toEqual([]);
  });

  it('is a row for each division on a phone, all folded, each with what is left in words', async () => {
    const { harness, root } = await open({ tablet: false });

    expect(root.querySelector('app-cost-breakdown table')).toBeNull();
    const parts = Array.from(
      root.querySelectorAll<HTMLButtonElement>('app-cost-breakdown button.part'),
    );
    expect(parts.map((part) => part.getAttribute('aria-expanded'))).toEqual([
      'false',
      'false',
      'false',
    ]);
    expect(texts(root, 'app-cost-breakdown .part__left')).toEqual([
      '₱1,635,000.00 left of ₱1,850,000.00',
      '₱2,286,000.00 left of ₱8,064,000.00',
      '₱3,187,000.00 left of ₱4,056,000.00',
      '₱10,700,000.00 left of ₱17,910,000.00',
    ]);

    parts[1]!.click();
    await settle(harness.fixture);
    expect(texts(root, '.part__more .sum-list > div')).toEqual([
      'Spent₱5,778,000.00',
      'Cast-In-Place Concrete₱180,750.00 over',
      'Concrete Reinforcement₱66,750.00 left',
    ]);
  });
});

describe('ProjectBudgetTab: the budget lines', () => {
  it('says how many lines there are and their total, for the whole filtered set', async () => {
    const { root } = await open();

    const sentence = root.querySelector('#lines-heading + p')!;
    expect(sentence.textContent?.trim()).toBe('2 lines, ₱17,910,000.00 with VAT');
    expect(sentence.getAttribute('role')).toBe('status');
    expect(text(root, 'section[aria-labelledby="lines-heading"] .panel__foot p')).toBe(
      '₱16,248,214.28 before VAT and ₱1,661,785.72 VAT.',
    );
  });

  it('words the total as what matches once a filter is on', async () => {
    const { root } = await open({ url: `/projects/${PROJECT_ID}/budget?division=3` });

    expect(text(root, '#lines-heading + p')).toBe('2 lines match, ₱17,910,000.00 with VAT');
  });

  it('lists each line as what it is and its total, and opens everything on record about it', async () => {
    const { harness, root } = await open();

    const rows = lineRows(root);
    expect(rows).toHaveLength(2);
    expect(text(rows[0]!, '.list-row__title')).toBe('Ready-mix concrete 4000 psi');
    expect(text(rows[0]!, '.list-row__sub')).toBe(
      '600 m³ × ₱5,800.00, 3300 Cast-In-Place Concrete',
    );
    expect(text(rows[0]!, '.line__total')).toBe('₱3,480,000.00');

    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(texts(panel, '.sum-list > div')).toEqual([
      'Quantity600 m³',
      'Unit cost₱5,800.00, includes VAT',
      'Before VAT₱3,107,142.86',
      'VAT₱372,857.14',
      'Total₱3,480,000.00',
      'Date1 May 2026',
      'Work3300 Cast-In-Place Concrete',
      'TypeMaterial',
    ]);
  });

  it('shows a voided line with its reason, out of the totals and with nothing to press, when asked for', async () => {
    const removed = budgetLineFixture({
      id: 'bl-9',
      status: 'Removed',
      removedReason: 'Replaced by a new quote',
    });
    const { harness, root } = await open({
      url: `/projects/${PROJECT_ID}/budget?removed=1`,
      permissions: WRITER,
      lines: pageWithTotals([removed], undefined, 1, 1),
    });

    expect(text(root, 'app-budget-lines-list app-status-chip')).toBe('Voided');
    expect(root.querySelector('.line--voided')).not.toBeNull();
    expect(text(root, 'section[aria-labelledby="lines-heading"] .panel__foot')).toContain(
      'Voided ones are not counted.',
    );
    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(text(panel, '.note')).toBe('Voided: Replaced by a new quote');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });

  it('offers the voided lines under a list of any length, and never counts them as a filter', async () => {
    const { harness, root, api, router } = await open({
      lines: pageWithTotals([budgetLineFixture()], undefined, 1, 2),
    });
    // Too short a list for the search and the filters, and the voided lines are still one press away.
    expect(root.querySelector('app-filter-toggle')).toBeNull();
    buttonNamed(root, 'Show 2 voided lines').click();
    await settle(harness.fixture);

    expect(new URL(router.url, 'http://app.test').searchParams.get('removed')).toBe('1');
    expect(lastFilters(api)['includeRemoved']).toBe(true);
    expect(root.querySelector('app-filter-toggle')).toBeNull();
    buttonNamed(root, 'Hide voided lines').click();
    await settle(harness.fixture);
    expect(lastFilters(api)['includeRemoved']).toBe(false);
  });

  it('says when every line was voided instead of saying there never was a budget', async () => {
    const none = pageWithTotals<BudgetLine>([], { netMinor: 0, vatMinor: 0, grossMinor: 0 }, 0, 3);
    const { harness, root, api } = await open({ permissions: WRITER, lines: none });

    expect(text(root, 'app-empty-state')).toContain('Every budget line was voided');
    expect(buttonLabels(root)).toContain('Add budget line');
    buttonNamed(root, 'Show 3 voided lines').click();
    await settle(harness.fixture);
    expect(lastFilters(api)['includeRemoved']).toBe(true);
  });

  it('asks the API for the filters in the address, and keeps them in the address when they change', async () => {
    const { harness, root, api, router } = await open({
      url: `/projects/${PROJECT_ID}/budget?division=3&itemType=Material&search=rebar&subProject=${SUB_PROJECT_ID}&page=2`,
    });

    expect(api['listBudgetLines']).toHaveBeenCalledWith(
      PROJECT_ID,
      {
        subProjectId: SUB_PROJECT_ID,
        division: 3,
        itemType: 'Material',
        search: 'rebar',
        includeRemoved: false,
      },
      { page: 2, pageSize: 25 },
    );
    // The filter panel opens by itself when filters are in use, and the button counts them.
    expect(text(root, 'app-filter-toggle')).toBe('Filters (3)');
    expect(root.querySelector('#budget-filters')).not.toBeNull();

    const division = Array.from(
      root.querySelectorAll<HTMLSelectElement>('#budget-filters select'),
    ).find((item) => item.closest('app-form-field')?.textContent?.includes('Division'))!;
    division.value = '15';
    division.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(harness.fixture);
    await harness.fixture.whenStable();
    const params = new URL(router.url, 'http://app.test').searchParams;
    expect(params.get('division')).toBe('15');
    expect(params.get('page')).toBeNull();
    expect(params.get('search')).toBe('rebar');
    expect(lastFilters(api)['division']).toBe(15);
  });

  it('searches as the person types and goes back to page 1', async () => {
    const { harness, root, api } = await open({
      url: `/projects/${PROJECT_ID}/budget?page=2`,
      lines: pageWithTotals([budgetLineFixture()], undefined, 40),
    });
    vi.useFakeTimers();
    try {
      type(root, 'app-search-box input', 'tile');
      vi.advanceTimersByTime(400);
    } finally {
      vi.useRealTimers();
    }
    await settle(harness.fixture);

    expect(lastFilters(api)['search']).toBe('tile');
    expect(api['listBudgetLines'].mock.calls.at(-1)![2]).toEqual({ page: 1, pageSize: 25 });
  });

  it('brings search and filters only once the list is long enough to need them', async () => {
    const short = await open();
    expect(short.root.querySelector('app-search-box, app-filter-toggle')).toBeNull();
    TestBed.resetTestingModule();

    const long = await open({ lines: pageWithTotals([budgetLineFixture()], undefined, 6) });
    expect(long.root.querySelector('app-search-box')).not.toBeNull();
    expect(text(long.root, 'app-filter-toggle')).toBe('Filters');
  });

  it('says when nothing matches and offers every line again', async () => {
    const { harness, root, router } = await open({
      url: `/projects/${PROJECT_ID}/budget?search=zzz`,
      lines: pageWithTotals([], { netMinor: 0, vatMinor: 0, grossMinor: 0 }),
    });

    expect(text(root, 'app-empty-state')).toContain('No budget lines match');
    buttonNamed(root, 'Show all budget lines').click();
    await settle(harness.fixture);
    expect(new URL(router.url, 'http://app.test').searchParams.get('search')).toBeNull();
  });

  it('shows the one next step when there is no budget yet', async () => {
    const empty = pageWithTotals([], { netMinor: 0, vatMinor: 0, grossMinor: 0 });
    const writer = await open({
      permissions: WRITER,
      lines: empty,
      summary: summaryFixture({
        position: {
          budgetMinor: 0,
          actualMinor: 0,
          remainingMinor: 0,
          usedBps: null,
          health: 'NoActivity',
        },
      }),
    });

    expect(text(writer.root, 'app-empty-state')).toContain(
      'This project has no budget yet. Add your first budget line to start tracking cost.',
    );
    expect(buttonLabels(writer.root)).toContain('Add budget line');
    // Nothing else is drawn for a project with no budget: no breakdown, no filters.
    expect(writer.root.querySelector('app-cost-breakdown')).toBeNull();
    expect(writer.root.querySelector('.toolbar')).toBeNull();
    TestBed.resetTestingModule();

    const reader = await open({
      permissions: READER,
      lines: empty,
      summary: summaryFixture({
        position: {
          budgetMinor: 0,
          actualMinor: 0,
          remainingMinor: 0,
          usedBps: null,
          health: 'NoActivity',
        },
      }),
    });
    expect(text(reader.root, 'app-empty-state')).toContain(
      'A cost engineer can add the first budget line.',
    );
    expect(buttonLabels(reader.root)).not.toContain('Add budget line');
  });

  it('says the lines could not load, with a way to try again', async () => {
    const failing = stub(() =>
      throwError(
        () =>
          new ApiError({
            status: 500,
            title: 'Something went wrong',
            detail: "We couldn't finish that. Try again in a moment.",
          }),
      ),
    );
    const { root } = await open({ api: { listBudgetLines: failing } });

    expect(text(root, 'app-api-error-alert')).toContain('Something went wrong');
    expect(buttonLabels(root)).toContain('Try again');
  });

  it('says once that nothing could be loaded, and tries everything again from that one button', async () => {
    const unreachable = () =>
      throwError(
        () =>
          new ApiError({
            status: 0,
            title: "Can't reach the server",
            detail: 'Check your internet connection, then try again.',
          }),
      );
    const listBudgetLines = stub(unreachable);
    const costSummary = stub(unreachable);
    const { harness, root } = await open({ api: { listBudgetLines, costSummary } });

    expect(root.querySelectorAll('app-api-error-alert')).toHaveLength(1);
    expect(root.querySelector('#lines-heading')).toBeNull();

    buttonNamed(root, 'Try again').click();
    await settle(harness.fixture);
    expect(listBudgetLines).toHaveBeenCalledTimes(2);
    expect(costSummary).toHaveBeenCalledTimes(2);
  });
});

describe('ProjectBudgetTab: who can change what', () => {
  it('gives people who may write the add button, and edit and void on a line', async () => {
    const { harness, root } = await open({ permissions: WRITER });

    expect(buttonLabels(root)).toContain('Add budget line');
    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(texts(panel, '.dialog-actions button')).toEqual([
      'Edit budget line',
      'Void budget line',
    ]);
  });

  it('shows people who may only read everything except the buttons', async () => {
    const { harness, root } = await open({ permissions: VIEWER_PERMISSIONS });

    expect(root.querySelector('app-cost-breakdown')).not.toBeNull();
    expect(lineRows(root)).toHaveLength(2);
    expect(buttonLabels(root)).not.toContain('Add budget line');
    // Hidden, not disabled: there is nothing greyed out either.
    expect(root.querySelector('button[disabled], button[aria-disabled="true"]')).toBeNull();
    // They can still download, and see a line in full.
    expect(texts(root, 'a[download]')).toEqual([
      'Download this summary (CSV)',
      'Download these lines (CSV)',
    ]);
    // And nothing about being archived is said to someone who could not have written anyway.
    expect(root.textContent).not.toContain('Archived');
    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });

  it('turns every write off for an archived project and says why to the people who could have written', async () => {
    const { harness, root } = await open({
      permissions: WRITER,
      project: projectFixture({ status: 'Archived' }),
    });

    expect(buttonLabels(root)).not.toContain('Add budget line');
    expect(text(root, 'section[aria-labelledby="lines-heading"] .rows__note')).toBe(
      "Archived: lines can't be added, changed or voided.",
    );
    // Reading still works.
    expect(lineRows(root)).toHaveLength(2);
    expect(root.querySelector('app-cost-breakdown')).not.toBeNull();
    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });

  it('says on a line of a locked budget how to add to that work', async () => {
    const { harness, root } = await open({
      permissions: WRITER,
      project: projectFixture({ budgetBaselineLocked: true }),
    });

    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    expect(text(panel, '.note')).toBe(
      'The budget is locked. Add to this work with a change order.',
    );
    expect(panel.querySelector('.dialog-actions')).toBeNull();
  });
});

describe('ProjectBudgetTab: downloads', () => {
  it('links the budget and the cost summary as plain downloads, the budget with the current filters', async () => {
    const { root } = await open({
      url: `/projects/${PROJECT_ID}/budget?division=3&removed=1&search=rebar`,
    });

    const budget = buttonNamed(root, 'Download these lines (CSV)') as HTMLAnchorElement;
    const summary = buttonNamed(root, 'Download this summary (CSV)') as HTMLAnchorElement;
    expect(budget.tagName).toBe('A');
    expect(budget.hasAttribute('download')).toBe(true);
    const url = new URL(budget.getAttribute('href')!, 'http://app.test');
    expect(url.pathname).toBe(`/api/projects/${PROJECT_ID}/budget-lines/export`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      division: '3',
      search: 'rebar',
      includeRemoved: 'true',
    });
    expect(summary.getAttribute('href')).toBe(`/api/projects/${PROJECT_ID}/cost-summary/export`);
  });
});

describe('ProjectBudgetTab: adding, editing and removing', () => {
  it('opens the form to add a line, and reloads the lines and the position after it is saved', async () => {
    const createBudgetLine = stub(() => of(budgetLineFixture()));
    const { harness, root, api } = await open({ permissions: WRITER, api: { createBudgetLine } });
    const linesBefore = api['listBudgetLines']!.mock.calls.length;
    const summaryBefore = api['costSummary']!.mock.calls.length;

    buttonNamed(root, 'Add budget line').click();
    await settle(harness.fixture);
    expect(root.querySelector('app-line-dialog')).not.toBeNull();
    expect(text(root, 'app-line-dialog .dialog__title')).toBe('Add budget line');
    type(root, '[formControlName="description"]', 'Gravel');
    root.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
    type(root, 'app-number-input input', '10');
    type(root, '[formControlName="unit"]', 'm³');
    type(root, 'app-money-input input', '1,000.00');
    Array.from(root.querySelectorAll<HTMLElement>('label.choice'))
      .find((item) => item.textContent?.includes('Unit cost includes VAT'))!
      .querySelector('input')!
      .click();
    root.querySelector<HTMLButtonElement>('app-line-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(createBudgetLine).toHaveBeenCalledTimes(1);
    expect(root.querySelector('app-line-dialog')).toBeNull();
    expect(api['listBudgetLines']!.mock.calls.length).toBe(linesBefore + 1);
    expect(api['costSummary']!.mock.calls.length).toBe(summaryBefore + 1);
  });

  it('opens the form filled in to edit a line', async () => {
    const { harness, root } = await open({ permissions: WRITER });

    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    buttonNamed(panel, 'Edit budget line').click();
    await settle(harness.fixture);

    // The panel gives way to the form.
    expect(root.querySelector('app-line-panel')).toBeNull();
    expect(text(root, 'app-line-dialog .dialog__title')).toBe('Edit budget line');
    expect(root.querySelector<HTMLInputElement>('[formControlName="description"]')!.value).toBe(
      'Ready-mix concrete 4000 psi',
    );
  });

  it('asks for a reason before removing, then removes with the version it loaded and reloads', async () => {
    const removeBudgetLine = stub(() => of(budgetLineFixture({ status: 'Removed' })));
    const { harness, root, api } = await open({ permissions: WRITER, api: { removeBudgetLine } });
    const linesBefore = api['listBudgetLines']!.mock.calls.length;

    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    buttonNamed(panel, 'Void budget line').click();
    await settle(harness.fixture);
    expect(text(root, 'app-reason-dialog .dialog__title')).toBe('Void this budget line?');
    expect(text(root, 'app-reason-dialog p')).toBe(
      'It stays on record and no longer counts in totals.',
    );

    // Without a reason nothing happens.
    root.querySelector<HTMLButtonElement>('app-reason-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    expect(removeBudgetLine).not.toHaveBeenCalled();
    expect(text(root, 'app-reason-dialog .field__error')).toBe(
      'Say why this budget line is being voided.',
    );

    type(root, 'app-reason-dialog textarea', '  Replaced by a new quote ');
    root.querySelector<HTMLButtonElement>('app-reason-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(removeBudgetLine).toHaveBeenCalledWith('bl-1', 'Replaced by a new quote', 4);
    expect(root.querySelector('app-reason-dialog')).toBeNull();
    expect(api['listBudgetLines']!.mock.calls.length).toBe(linesBefore + 1);
  });

  it('keeps the dialog and the reason when the server refuses, and offers a reload after a conflict', async () => {
    const conflict = new ApiError({
      status: 409,
      title: 'Someone else changed this',
      detail: 'Reload to see the latest.',
      code: 'concurrency_conflict',
    });
    const removeBudgetLine = stub(() => throwError(() => conflict));
    const { harness, root, api } = await open({ permissions: WRITER, api: { removeBudgetLine } });

    const panel = await openLine(harness, root, 'Ready-mix concrete 4000 psi');
    buttonNamed(panel, 'Void budget line').click();
    await settle(harness.fixture);
    type(root, 'app-reason-dialog textarea', 'Duplicate');
    root.querySelector<HTMLButtonElement>('app-reason-dialog button[type="submit"]')!.click();
    await settle(harness.fixture);

    expect(text(root, 'app-reason-dialog app-api-error-alert')).toContain(
      'Someone else changed this',
    );
    expect(root.querySelector<HTMLTextAreaElement>('app-reason-dialog textarea')!.value).toBe(
      'Duplicate',
    );
    const linesBefore = api['listBudgetLines']!.mock.calls.length;

    Array.from(root.querySelectorAll<HTMLButtonElement>('app-reason-dialog button'))
      .find((item) => item.textContent?.trim() === 'Reload')!
      .click();
    await settle(harness.fixture);

    expect(root.querySelector('app-reason-dialog')).toBeNull();
    expect(api['listBudgetLines']!.mock.calls.length).toBe(linesBefore + 1);
  });
});
