import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { PagedResult } from '../../core/api/paged-result';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts, type } from '../../testing/dom';
import { VIEWER_PERMISSIONS, pageOf, signInForTest } from '../../testing/session-fixture';
import { OutlookApi } from '../outlook/outlook-api';
import { ProjectStandings } from '../outlook/outlook.models';
import {
  NOBODY,
  idleStanding,
  standingFixture,
  standingsFixture,
} from '../outlook/testing/outlook-fixtures';
import { ProjectListPage } from './project-list-page';
import { ProjectsApi } from './projects-api';
import { ProjectListItem, ProjectListParams } from './projects.models';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

const harbour: ProjectListItem = {
  id: 'p1',
  name: 'Harbour Tower',
  client: 'Acme Realty',
  location: 'Cebu',
  status: 'Active',
  startDate: '2026-12-03',
  targetEndDate: '2027-03-01',
  contractPriceMinor: 125000000,
  subProjectCount: 2,
  version: 1,
};

const clinic: ProjectListItem = {
  id: 'p2',
  name: 'Riverside Clinic',
  client: null,
  location: null,
  status: 'Planning',
  startDate: '2026-11-02',
  targetEndDate: null,
  contractPriceMinor: null,
  subProjectCount: 0,
  version: 3,
};

interface Options {
  readonly url?: string;
  readonly standings?: ProjectStandings;
  readonly load?: (params: ProjectListParams) => Observable<ProjectStandings>;
  readonly viewer?: boolean;
}

/** The list as someone who sees costs has it: where every project stands. */
async function open(options: Options = {}) {
  const standings = vi.fn(options.load ?? (() => of(options.standings ?? standingsFixture())));
  return {
    ...(await openPage(
      { projects: standings },
      { list: vi.fn(() => of(pageOf([]))) },
      options.viewer ? { roles: ['Viewer'], permissions: VIEWER_PERMISSIONS } : {},
      options.url,
    )),
    list: standings,
  };
}

/** The list as someone who may not see costs has it (a warehouse keeper). */
async function openWithoutCosts(
  options: { url?: string; result?: PagedResult<ProjectListItem> } = {},
) {
  const list = vi.fn(() => of(options.result ?? pageOf([harbour, clinic])));
  const standings = vi.fn(() => of(standingsFixture()));
  return {
    ...(await openPage(
      { projects: standings },
      { list },
      { roles: ['WarehouseKeeper'], permissions: ['projects.read', 'inventory.read'] },
      options.url,
    )),
    list,
    standings,
  };
}

async function openPage(
  outlook: object,
  projects: object,
  person: Parameters<typeof signInForTest>[2],
  url = '/projects',
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects', component: ProjectListPage },
        { path: 'projects/new', component: Blank },
        { path: 'projects/:id', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: OutlookApi, useValue: outlook },
      { provide: ProjectsApi, useValue: projects },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), person);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, ProjectListPage);
  await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    router: TestBed.inject(Router),
  };
}

/** The first page of many projects, so the page offers its search and filters. */
const many = (projectCount = 60) =>
  standingsFixture([standingFixture(), idleStanding()], { projectCount });

const requests = (list: ReturnType<typeof vi.fn>) =>
  list.mock.calls.map(([params]) => params as ProjectListParams);
const paramsOf = (url: string) =>
  Object.fromEntries(new URL(url, 'http://app.test').searchParams.entries());

const sheets = (root: HTMLElement) => root.querySelectorAll<HTMLElement>('.sheet');
const factsOf = (sheet: HTMLElement) =>
  Object.fromEntries(
    Array.from(sheet.querySelectorAll('.sheet__facts > div')).map((fact) => [
      text(fact, 'dt'),
      text(fact, 'dd'),
    ]),
  );

describe('ProjectListPage: where every project stands', () => {
  it('shows each project with who it is for, its dates, a ruler and the figures people compare by', async () => {
    const { root } = await open();

    const [riverside] = sheets(root);
    expect(text(riverside!, 'h2 a')).toBe('Riverside Residences');
    expect(text(riverside!, '.sheet__head p')).toBe(
      'Riverside Land Corp., Cebu City. 1 May 2026 to 1 Jul 2027',
    );
    expect(
      riverside!.querySelector('app-ruler [role="img"]')!.getAttribute('aria-label'),
    ).toContain('Spent ₱9,737,600');
    expect(factsOf(riverside!)).toEqual({
      Budget: '₱18.44M',
      Spent: '₱9.74M',
      'Likely finish': '₱29.28M',
      'Contract price': '₱48.85M',
      'Work done': '33%',
    });
  });

  it('links each project to its page', async () => {
    const { root } = await open();

    expect(root.querySelector('.sheet a')!.getAttribute('href')).toBe('/projects/p-river');
  });

  it('never says On track while the server says the forecast is over budget, and words how far over', async () => {
    // Money spent alone says on track; the pace of the work says it finishes over.
    const { root } = await open();

    expect(texts(sheets(root)[0]!, 'app-status-chip')).toEqual(['Likely ₱10.84M over budget']);
    expect(root.textContent).not.toContain('On track');
  });

  it('says of a finished project how it ended, and that it is over only when it cost more', async () => {
    const quiet = standingFixture({
      id: 'p-done',
      name: 'Hilltop House',
      status: 'Completed',
      healthSignal: { health: 'NearLimit', source: 'Spent', overBudgetMinor: 0 },
    });
    const over = standingFixture({
      id: 'p-over',
      name: 'Old Pier',
      status: 'Completed',
      healthSignal: { health: 'OverBudget', source: 'Spent', overBudgetMinor: 5_000_000 },
    });
    const { root } = await open({ standings: standingsFixture([over, quiet]) });

    expect(texts(sheets(root)[0]!, 'app-status-chip')).toEqual(['Over budget', 'Completed']);
    expect(texts(sheets(root)[1]!, 'app-status-chip')).toEqual(['Completed']);
    expect(text(sheets(root)[1]!, '.sheet__facts')).toContain('Finished₱8.71M under');
    expect(root.textContent).not.toContain('Likely finish');
  });

  it('shows a project with nothing budgeted or spent as one quiet line, not a row of zeros', async () => {
    const { root } = await open();

    const harbor = sheets(root)[1]!;
    expect(texts(harbor, 'p')).toEqual([
      'Harbor Logistics. From 3 Dec 2026',
      'The contract is ₱12M. No budget yet, so there is nothing to compare.',
    ]);
    // Its state is said because it is not the usual one; its health is not, because there is none.
    expect(texts(harbor, 'app-status-chip')).toEqual(['Planning']);
    expect(harbor.textContent).not.toContain('₱0');
  });

  it("counts the projects that need a look from the server's totals, not from the page on screen", async () => {
    const { root } = await open({
      standings: standingsFixture([standingFixture(), idleStanding()], {
        projectCount: 45,
        healthCounts: {
          overBudget: 20,
          unbudgeted: 4,
          nearLimit: 5,
          onTrack: 15,
          forecastOverBudget: 1,
        },
      }),
    });

    expect(root.textContent).toContain('30 of 45 need a look and are listed first.');
  });

  it('uses the singular for one, and says nothing when none needs a look', async () => {
    const one = await open();
    expect(one.root.textContent).toContain('1 of 2 needs a look and is listed first.');
    TestBed.resetTestingModule();

    const none = await open({
      standings: standingsFixture(undefined, { healthCounts: { ...NOBODY, onTrack: 2 } }),
    });
    expect(none.root.textContent).not.toContain('listed first');
  });

  it('adds every project up in one fold, with the exact amounts and whether they include VAT', async () => {
    const { root } = await open();

    const fold = root.querySelector('details')!;
    expect(text(fold, 'summary')).toBe('All 2 projects together ₱9.74M spent of ₱18.44M');
    expect(texts(fold, 'dd.money')).toEqual(['₱18,444,000.00', '₱9,737,600.00', '₱8,706,400.00']);
    expect(text(fold, '.fold__body > p')).toBe('Amounts include VAT');
    TestBed.resetTestingModule();

    const before = await open({
      standings: standingsFixture(undefined, {}, { basis: 'ExcludingVat' }),
    });
    expect(text(before.root, 'details .fold__body > p')).toBe('Amounts exclude VAT');
  });

  it('adds nothing up for a single project, or while no project has money to add', async () => {
    const single = await open({ standings: standingsFixture([standingFixture()]) });
    expect(single.root.querySelector('details')).toBeNull();
    TestBed.resetTestingModule();

    const idle = await open({
      standings: standingsFixture([idleStanding(), idleStanding({ id: 'p-2' })], {
        health: 'NoActivity',
        healthCounts: NOBODY,
      }),
    });
    expect(idle.root.querySelector('details')).toBeNull();
  });

  it('asks for the first page of everything except archived projects', async () => {
    const { list } = await open();

    expect(requests(list)).toEqual([{ search: '', status: '', page: 1, pageSize: 25 }]);
  });
});

describe('ProjectListPage for someone who cannot see costs', () => {
  it('lists the projects with their dates and state, and no amount anywhere', async () => {
    const { root, standings } = await openWithoutCosts();

    expect(texts(root, '.list-row__title')).toEqual(['Harbour Tower', 'Riverside Clinic']);
    expect(texts(root, '.list-row__sub')).toEqual([
      'Acme Realty, Cebu. 3 Dec 2026 to 1 Mar 2027',
      'From 2 Nov 2026',
    ]);
    // "Active" is what a project normally is, so only the other one says its state.
    expect(texts(root, 'app-status-chip')).toEqual(['Planning']);
    expect(root.textContent).not.toMatch(/₱|PHP|1,250,000|Contract price|Not set/);
    // The report with the amounts is not even asked for.
    expect(standings).not.toHaveBeenCalled();
  });

  it('links each project to its page', async () => {
    const { root } = await openWithoutCosts();

    expect(root.querySelector('.list-row')!.getAttribute('href')).toBe('/projects/p1');
  });
});

describe('ProjectListPage empty states', () => {
  it('invites a manager to add the first project', async () => {
    const { root } = await open({ standings: standingsFixture([]) });

    expect(text(root, 'app-empty-state')).toContain('No projects yet');
    expect(
      buttonNamed(root.querySelector('app-empty-state')!, 'New project').getAttribute('href'),
    ).toBe('/projects/new');
  });

  it('does not offer "New project" to someone who cannot add one', async () => {
    const { root } = await open({ standings: standingsFixture([]), viewer: true });

    expect(text(root, 'app-empty-state')).toContain('A project manager can add the first project.');
    expect(root.textContent).not.toContain('New project');
  });

  it('says nothing matches a search, and clearing it goes back to the full list', async () => {
    const { harness, root, router } = await open({
      url: '/projects?search=zzz',
      standings: standingsFixture([]),
    });

    expect(text(root, 'app-empty-state')).toContain('No projects match');
    buttonNamed(root, 'Show all projects').click();
    await settle(harness.fixture);

    expect(router.url).toBe('/projects');
  });
});

describe('ProjectListPage paging, filters and search', () => {
  it('pages on the server: Next asks the API for page 2 and writes it to the address', async () => {
    const { harness, root, list, router } = await open({ standings: many() });
    expect(text(root, '.pager__summary')).toBe('Showing 1 to 25 of 60 projects');

    buttonNamed(root, 'Next').click();
    await settle(harness.fixture);

    expect(paramsOf(router.url)).toEqual({ page: '2' });
    expect(requests(list).at(-1)).toMatchObject({ page: 2, pageSize: 25 });
  });

  it('shows no pager when everything fits on one page', async () => {
    const { root } = await open();

    expect(root.querySelector('app-pager nav')).toBeNull();
  });

  it('keeps search and filters away while a handful of projects fit on the screen', async () => {
    const few = await open();
    expect(few.root.querySelector('app-search-box')).toBeNull();
    expect(few.root.querySelector('.filter-chips')).toBeNull();
    TestBed.resetTestingModule();

    const more = await open({ standings: many(6) });
    expect(more.root.querySelector('app-search-box')).not.toBeNull();
    expect(texts(more.root, '.filter-chip')).toEqual([
      'All',
      'Planning',
      'Active',
      'On hold',
      'Completed',
      'Archived',
    ]);
  });

  it('filters by status from a chip, starting again at page 1', async () => {
    const { harness, root, list, router } = await open({
      url: '/projects?page=3',
      standings: many(),
    });

    buttonNamed(root, 'Active').click();
    await settle(harness.fixture);

    expect(paramsOf(router.url)).toEqual({ status: 'Active' });
    expect(requests(list).at(-1)).toMatchObject({ status: 'Active', page: 1 });
    expect(buttonNamed(root, 'Active').getAttribute('aria-pressed')).toBe('true');
    expect(buttonNamed(root, 'All').getAttribute('aria-pressed')).toBe('false');
  });

  it('sends Archived as a status of its own, since "All" leaves archived projects out', async () => {
    const { harness, root, list } = await open({ standings: many() });

    buttonNamed(root, 'Archived').click();
    await settle(harness.fixture);

    expect(requests(list).at(-1)).toMatchObject({ status: 'Archived' });
  });

  it('leads to the archived projects from the end of the list, even when it is short', async () => {
    const { harness, root, router } = await open();

    buttonNamed(root, 'See archived projects').click();
    await settle(harness.fixture);

    expect(paramsOf(router.url)).toEqual({ status: 'Archived' });
    expect(texts(root, 'button')).not.toContain('See archived projects');
  });

  it('waits for a pause in typing before searching', async () => {
    const { harness, root, list, router } = await open({ standings: many() });
    const before = requests(list).length;

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      type(root, 'input[type="search"]', 'tower');
      vi.advanceTimersByTime(299);
      expect(requests(list)).toHaveLength(before);
      vi.advanceTimersByTime(1);
    } finally {
      vi.useRealTimers();
    }
    await settle(harness.fixture);

    expect(requests(list).at(-1)).toMatchObject({ search: 'tower', page: 1 });
    expect(paramsOf(router.url)).toEqual({ search: 'tower' });
  });

  it('reads the filters from a shared link', async () => {
    const { root, list } = await open({ url: '/projects?search=tower&status=OnHold&page=2' });

    expect(requests(list)[0]).toMatchObject({ search: 'tower', status: 'OnHold', page: 2 });
    expect((root.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('tower');
    expect(buttonNamed(root, 'On hold').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('ProjectListPage when the list cannot load', () => {
  it('shows a calm message with a reference, and Try again asks again', async () => {
    let fail = true;
    const { harness, root, list } = await open({
      load: () =>
        fail
          ? throwError(
              () =>
                new ApiError({
                  status: 500,
                  title: 'Something went wrong',
                  detail: "We couldn't finish that. Try again in a moment.",
                  traceId: 'ref-77',
                }),
            )
          : of(standingsFixture([standingFixture()])),
    });

    expect(text(root, 'app-api-error-alert')).toContain(
      "We couldn't finish that. Try again in a moment.",
    );
    expect(text(root, 'app-api-error-alert')).toContain('Reference: ref-77');
    expect(sheets(root)).toHaveLength(0);

    fail = false;
    buttonNamed(root, 'Try again').click();
    await settle(harness.fixture);

    expect(list.mock.calls.length).toBeGreaterThan(1);
    expect(sheets(root)).toHaveLength(1);
    expect(root.querySelector('app-api-error-alert .alert')).toBeNull();
  });
});
