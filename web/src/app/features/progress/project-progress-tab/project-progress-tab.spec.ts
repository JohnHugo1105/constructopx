import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../../core/api/api-error';
import { ToastService } from '../../../core/notifications/toast-service';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { Viewport } from '../../../shared/ui/viewport/viewport';
import { buttonNamed, flushMicrotasks, settle, text, texts, type } from '../../../testing/dom';
import { signInForTest } from '../../../testing/session-fixture';
import { PROJECT_ID, projectFixture } from '../../costing/testing/costing-fixtures';
import { ProjectContext } from '../../projects/project-context';
import { ProjectsApi } from '../../projects/projects-api';
import { Project } from '../../projects/projects.models';
import { ScheduleApi } from '../../schedule/schedule-api';
import { curveFixture, scheduleFixture } from '../../schedule/testing/schedule-fixtures';
import { INLINE_LINE_LIMIT, ProgressApi } from '../progress-api';
import { Progress } from '../progress.models';
import { ProgressState } from '../progress-state';
import {
  COLUMNS_ID,
  FOOTINGS_ID,
  earnedValueFixture,
  manyLinesFixture,
  linesPage,
  progressFixture,
  untouchedFixture,
  withoutLines,
} from '../testing/progress-fixtures';
import { ProjectProgressTab } from './project-progress-tab';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

interface Options {
  readonly project?: Project;
  readonly permissions?: readonly string[];
  readonly report?: Progress;
  readonly api?: Record<string, Mock<Call>>;
  readonly url?: string;
  readonly phone?: boolean;
}

/** What the server answers when it is asked what unsaved changes would do. */
const TRIED = earnedValueFixture({
  forecastMinor: 80000000,
  forecastVarianceMinor: 90000000,
  percentCompleteBps: 5000,
  forecastMarginMinor: 220000000,
});

const READER = [Permission.projectsRead, Permission.progressRead];
const WRITER = [...READER, Permission.progressWrite];

async function open(options: Options = {}) {
  const api = {
    get: stub(() => {
      const report = options.report ?? progressFixture();
      const lineCount = report.divisions.reduce((total, division) => total + division.lineCount, 0);
      return of(lineCount <= INLINE_LINE_LIMIT ? report : withoutLines(report));
    }),
    lines: stub((_project, division, page, pageSize) =>
      of(linesPage(options.report ?? progressFixture(), division as number | null, page as number, pageSize as number)),
    ),
    history: stub(() => of({ items: [], total: 0, page: 1, pageSize: 10 })),
    record: stub(() => of({ asOfDate: '2026-11-02', linesUpdated: 1, recordedAtUtc: '2026-11-02T03:00:00Z' })),
    preview: stub(() => of(TRIED)),
    ...options.api,
  };
  const scheduleApi = {
    get: stub(() => of(scheduleFixture())),
    curve: stub(() => of(curveFixture())),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'projects/:id/progress', component: ProjectProgressTab }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: ProjectsApi, useValue: {} },
      { provide: ProgressApi, useValue: api },
      { provide: ScheduleApi, useValue: scheduleApi },
      ...(options.phone
        ? [
            {
              provide: Viewport,
              useValue: { isTablet: signal(false), isDesktop: signal(false) },
            },
          ]
        : []),
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    { roles: ['Custom'], permissions: options.permissions ?? WRITER },
  );
  TestBed.inject(ProjectContext).replace(options.project ?? projectFixture());
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? `/projects/${PROJECT_ID}/progress`, ProjectProgressTab);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, api, scheduleApi };
}

const rowOf = (root: HTMLElement, description: string) =>
  Array.from(root.querySelectorAll<HTMLElement>('app-progress-line-row')).find(
    (row) => text(row, '.name') === description,
  )!;
const percentField = (root: HTMLElement, description: string) =>
  root.querySelector<HTMLInputElement>(`input[aria-label="Percent built, ${description}"]`);
const slider = (root: HTMLElement, description: string) =>
  root.querySelector<HTMLInputElement>(`input[aria-label="How much of ${description} is built"]`)!;
const divisionHeads = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('.division button'));
/** The lines that wait to be saved, each marked as such. */
const unsaved = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('app-progress-line-row'))
    .filter((row) => row.querySelector('app-status-chip'))
    .map((row) => `${text(row, '.name')}: ${text(row, 'app-status-chip')}`);
const canSave = (root: HTMLElement) => root.querySelector('app-progress-save') !== null;
const figures = (root: HTMLElement) => texts(root, '.standing .sum-list > div');

function set(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function typePercent(
  harness: RouterTestingHarness,
  root: HTMLElement,
  description: string,
  value: string,
) {
  set(percentField(root, description)!, value);
  await settle(harness.fixture);
}

describe('ProjectProgressTab: where the project stands', () => {
  it('says where the project will finish, what is built and what is kept, then what is behind it, from the server figures', async () => {
    const { root } = await open();

    expect(text(root, '#standing-heading')).toBe('Where the project stands');
    expect(figures(root)).toEqual([
      'Likely finish ₱850,000.00',
      'Against the budget ₱850,000.00 under',
      'Work done 47%',
      'Margin you keep ₱2,150,000.00',
    ]);
    expect(texts(root, '.standing .facts li')).toEqual([
      'Spent ₱400,000.00 for work worth ₱800,000.00',
      'Each peso spent is earning ₱2.00 of work.',
      'Ahead of schedule: the work done is 118% of what was planned by today.',
    ]);
    expect(text(root, '.standing details .text-muted')).toBe(
      'Last updated 20 Oct 2026. Amounts include VAT.',
    );
  });

  it('leaves out the margin without a contract price and the schedule without a target end date', async () => {
    const report = progressFixture();
    const { root } = await open({
      report: {
        ...report,
        earnedValue: {
          ...report.earnedValue,
          contractPriceMinor: null,
          forecastMarginMinor: null,
          spiBps: null,
          plannedMinor: null,
          plannedPercentBps: null,
        },
      },
    });

    expect(figures(root).some((figure) => figure.includes('Margin'))).toBe(false);
    expect(texts(root, '.standing .facts li').some((fact) => fact.includes('schedule'))).toBe(false);
  });

  it('says what the figures will show before any progress exists, with the update form right there', async () => {
    const { root } = await open({ report: untouchedFixture() });

    expect(figures(root)).toEqual([]);
    expect(text(root, 'app-progress-standing')).toContain('No progress is recorded yet.');
    expect(root.querySelector('.standing details')).toBeNull();
    expect(root.querySelectorAll('input[type="text"]').length).toBe(3);
  });

  it('tells people who cannot record that someone else has to', async () => {
    const { root } = await open({ report: untouchedFixture(), permissions: READER });

    expect(text(root, '#lines-heading + p')).toBe(
      'No progress has been recorded yet. A project manager or cost engineer can record it.',
    );
    expect(root.querySelectorAll('input').length).toBe(0);
  });

  it('points to the budget when the project has no budget lines', async () => {
    const { root } = await open({
      report: progressFixture({ hasProgress: false, divisions: [] }),
      permissions: [...WRITER, Permission.costsWrite],
    });

    expect(text(root, 'app-empty-state')).toContain('No budget lines yet');
    expect(root.querySelector('.standing')).toBeNull();
    expect(buttonNamed(root, 'Go to the budget').getAttribute('href')).toBe(
      `/projects/${PROJECT_ID}/budget`,
    );
    TestBed.resetTestingModule();

    // Someone who can't write a budget is told who does, not asked for one.
    const reader = await open({
      report: progressFixture({ hasProgress: false, divisions: [] }),
      permissions: [Permission.projectsRead, Permission.progressRead],
    });
    expect(text(reader.root, 'app-empty-state')).toContain('A cost engineer can add them.');
    expect(reader.root.querySelector('app-empty-state a')).toBeNull();
  });
});

describe('ProjectProgressTab: the lines', () => {
  it('groups lines by division with each division rolled up, open when the list is short, and draws a lone line as itself', async () => {
    const { root, api } = await open();

    expect(divisionHeads(root).map((head) => text(head, '.division__name'))).toEqual(['Concrete']);
    expect(text(divisionHeads(root)[0]!, '.division__name + span')).toBe('40%');
    expect(texts(root, '.division__about')).toEqual([
      '₱600,000.00 worth of ₱1,500,000.00, 2 lines',
    ]);
    expect(texts(root, '.name')).toEqual(['Footings', 'Columns', 'Site office']);
    expect(text(rowOf(root, 'Footings'), '.about')).toBe(
      '3100, ₱1,000,000.00 budget. Updated 20 Oct 2026',
    );
    // With no heading above it, the line says its division itself.
    expect(text(rowOf(root, 'Site office'), '.about')).toBe(
      'Not yet assigned to a division, ₱200,000.00 budget. Updated 20 Oct 2026',
    );
    expect(api.get).toHaveBeenCalledOnce();
    expect(api.lines).not.toHaveBeenCalled();
  });

  it('folds and opens a division', async () => {
    const { harness, root } = await open();
    const head = divisionHeads(root)[0]!;
    expect(head.getAttribute('aria-expanded')).toBe('true');

    head.click();
    await settle(harness.fixture);

    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(texts(root, '.name')).toEqual(['Site office']);
  });

  it('starts folded and draws only part of a very long division until asked for more', async () => {
    const { harness, root, api } = await open({ report: manyLinesFixture(100) });
    const drawn = () => root.querySelectorAll('app-progress-line-row').length;
    expect(drawn()).toBe(0);
    // The report carries no lines: none are fetched until a division is opened.
    expect(api.lines).not.toHaveBeenCalled();

    divisionHeads(root)[0]!.click();
    await settle(harness.fixture);
    expect(drawn()).toBe(40);

    buttonNamed(root, 'Show more lines (60 left)').click();
    await settle(harness.fixture);
    expect(drawn()).toBe(80);
    // A page of 40 at a time, never the whole division.
    expect(api.lines.mock.calls.map((call) => [call[2], call[3], call[4]])).toEqual([
      [1, 40, progressFixture().asOfDate],
      [2, 40, progressFixture().asOfDate],
    ]);
  });

  it('waits for an in-flight load before refreshing both loaded pages, and keeps edits made meanwhile', async () => {
    const report = manyLinesFixture(100);
    const secondPage = new Subject<ReturnType<typeof linesPage>>();
    let requests = 0;
    const lines = stub((_project, division, page, pageSize) => {
      requests++;
      return requests === 2
        ? secondPage
        : of(linesPage(report, division as number | null, page as number, pageSize as number));
    });
    const { harness, root } = await open({ report, api: { lines } });
    const state = harness.routeDebugElement!.injector.get(ProgressState);

    divisionHeads(root)[0]!.click();
    await settle(harness.fixture);
    buttonNamed(root, 'Show more lines (60 left)').click();
    state.reload();
    await settle(harness.fixture);
    expect(lines).toHaveBeenCalledTimes(2);
    const description = report.divisions[0]!.lines[0]!.description;
    await typePercent(harness, root, description, '75');

    secondPage.next(linesPage(report, report.divisions[0]!.division, 2, 40));
    secondPage.complete();
    await flushMicrotasks(8);
    await settle(harness.fixture);

    expect(lines.mock.calls.map((call) => call[2])).toEqual([1, 2, 1, 2]);
    expect(root.querySelectorAll('app-progress-line-row')).toHaveLength(80);
    expect(percentField(root, description)?.value).toBe('75');
    expect(unsaved(root)).toEqual(['Line 1: Changed from 10%, not saved']);
  });

  it('says which lines were never updated, and how many, because they make the finish read too high', async () => {
    const report = progressFixture();
    const { root } = await open({
      report: {
        ...report,
        divisions: report.divisions.map((division, index) =>
          index > 0
            ? division
            : {
                ...division,
                notUpdatedCount: 1,
                lines: division.lines.map((line) =>
                  line.budgetLineId === COLUMNS_ID
                    ? { ...line, percentBps: 0, lastUpdatedOn: null }
                    : line,
                ),
              },
        ),
      },
    });

    expect(text(rowOf(root, 'Columns'), '.about')).toBe(
      '3300, ₱500,000.00 budget. Never updated',
    );
    expect(text(root, '.division__about')).toContain('2 lines, 1 never updated');
    expect(text(root, '.panel__head')).toContain('1 line never updated');
  });
});

describe('ProjectProgressTab: recording', () => {
  it('shows nothing to save until a line changes, then marks each changed line', async () => {
    const { harness, root } = await open();
    expect(canSave(root)).toBe(false);

    await typePercent(harness, root, 'Footings', '60');
    expect(canSave(root)).toBe(true);
    expect(unsaved(root)).toEqual(['Footings: Changed from 50%, not saved']);

    await typePercent(harness, root, 'Columns', '25');
    expect(unsaved(root)).toHaveLength(2);

    // Typing a line back to what is saved is no change.
    await typePercent(harness, root, 'Columns', '20');
    expect(unsaved(root)).toEqual(['Footings: Changed from 50%, not saved']);
  });

  it('moves the slider and the exact percent together', async () => {
    const { harness, root } = await open();
    expect(slider(root, 'Footings').value).toBe('50');

    set(slider(root, 'Footings'), '55');
    await settle(harness.fixture);
    expect(percentField(root, 'Footings')!.value).toBe('55');
    expect(slider(root, 'Footings').getAttribute('aria-valuetext')).toBe('55%');

    // The field keeps the exact figure; the slider stands at the nearest whole percent.
    await typePercent(harness, root, 'Footings', '62.4');
    expect(percentField(root, 'Footings')!.value).toBe('62.4');
    expect(slider(root, 'Footings').value).toBe('62');
  });

  it('asks why only when a line goes down', async () => {
    const { harness, root } = await open();

    await typePercent(harness, root, 'Footings', '60');
    expect(root.textContent).not.toContain('Why did it go down?');

    await typePercent(harness, root, 'Footings', '40');
    expect(root.textContent).toContain('Why did it go down?');
  });

  it('shows a typed percent that is not a percent on its line and does not save', async () => {
    const { harness, root, api } = await open();

    await typePercent(harness, root, 'Footings', 'lots');
    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(text(rowOf(root, 'Footings'), '[role="alert"]')).toBe(
      'Enter a percent between 0 and 100.',
    );
    expect(percentField(root, 'Footings')!.getAttribute('aria-invalid')).toBe('true');
    expect(api['record']).not.toHaveBeenCalled();
    // Nor is the server asked what "lots" would do to the finish.
    expect(api['preview']).not.toHaveBeenCalled();
  });

  it('saves every changed line together with the date, the note and the percent the person saw, then reloads', async () => {
    const { harness, root, api } = await open();
    await typePercent(harness, root, 'Footings', '40');
    type(root, 'textarea', 'Two footings were redone');
    await typePercent(harness, root, 'Columns', '30');

    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(api['record']).toHaveBeenCalledTimes(1);
    const [projectId, request] = api['record']!.mock.calls[0] as [string, Record<string, unknown>];
    expect(projectId).toBe(PROJECT_ID);
    expect(request['asOfDate']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(request['clientRequestId']).toEqual(expect.any(String));
    expect(request['lines']).toEqual([
      { budgetLineId: FOOTINGS_ID, percentBps: 4000, note: 'Two footings were redone', expectedPercentBps: 5000 },
      { budgetLineId: COLUMNS_ID, percentBps: 3000, note: null, expectedPercentBps: 2000 },
    ]);
    expect(TestBed.inject(ToastService).toasts().at(-1)?.message).toBe('Progress saved for 1 line.');
    expect(api['get']).toHaveBeenCalledTimes(2);
    expect(canSave(root)).toBe(false);
  });

  it('is true for today unless another day is picked', async () => {
    const { harness, root, api } = await open();
    await typePercent(harness, root, 'Footings', '60');
    expect(root.querySelector('app-progress-save input[type="date"]')).toBeNull();

    texts(root, 'app-progress-save .text-link').forEach((label, index) =>
      expect(label).toMatch(index === 0 ? /^As of today, / : /^Undo changes$/),
    );
    root.querySelector<HTMLButtonElement>('app-progress-save .text-link')!.click();
    await settle(harness.fixture);
    set(root.querySelector<HTMLInputElement>('app-progress-save input[type="date"]')!, '2026-10-30');
    await settle(harness.fixture);
    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(api['record']!.mock.calls[0]![1]).toMatchObject({ asOfDate: '2026-10-30' });
  });

  it('puts the server message on the line it is about and keeps what the person typed', async () => {
    const refusal = new ApiError({
      status: 422,
      title: 'Some details need your attention',
      detail: 'Check the highlighted fields.',
      code: 'validation_failed',
      errors: { 'lines[0].note': ['Say why the progress went down, for example rework.'] },
    });
    const { harness, root } = await open({ api: { record: stub(() => throwError(() => refusal)) } });
    await typePercent(harness, root, 'Footings', '40');

    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(text(rowOf(root, 'Footings'), '.field__error')).toBe(
      'Say why the progress went down, for example rework.',
    );
    expect(percentField(root, 'Footings')!.value).toBe('40');
    expect(unsaved(root)).toEqual(['Footings: Changed from 50%, not saved']);
  });

  it('shows a stale figure as a conflict with a way to reload, and keeps the edit', async () => {
    const conflict = new ApiError({
      status: 409,
      title: 'This record changed',
      detail: 'Someone else changed this record while you were editing.',
      code: 'concurrency_conflict',
    });
    const { harness, root, api } = await open({ api: { record: stub(() => throwError(() => conflict)) } });
    await typePercent(harness, root, 'Footings', '60');

    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(text(root, 'app-progress-save')).toContain('This record changed');
    buttonNamed(root, 'Reload progress').click();
    await settle(harness.fixture);
    expect(api['get']).toHaveBeenCalledTimes(2);
    expect(unsaved(root)).toEqual(['Footings: Changed from 50%, not saved']);
  });

  it('sends the percentage originally edited after a refresh reveals a newer saved percentage', async () => {
    const original = progressFixture();
    const current = progressFixture({
      divisions: original.divisions.map((division) => ({
        ...division,
        lines: division.lines.map((line) => line.budgetLineId === FOOTINGS_ID ? { ...line, percentBps: 5500 } : line),
      })),
    });
    const get = stub(() => of(current)).mockReturnValueOnce(of(original));
    const conflict = new ApiError({
      status: 409,
      title: 'This record changed',
      detail: 'Someone else changed this record while you were editing.',
      code: 'concurrency_conflict',
    });
    const record = stub(() => throwError(() => conflict));
    const { harness, root } = await open({ api: { get, record } });
    await typePercent(harness, root, 'Footings', '70');

    harness.routeDebugElement!.injector.get(ProgressState).reload();
    await settle(harness.fixture);
    expect(percentField(root, 'Footings')?.value).toBe('70');
    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);

    expect(record).toHaveBeenCalledWith(PROJECT_ID, expect.objectContaining({
      lines: [{ budgetLineId: FOOTINGS_ID, percentBps: 7000, note: null, expectedPercentBps: 5000 }],
    }));
    expect(text(root, 'app-progress-save')).toContain('This record changed');
    expect(unsaved(root)).toHaveLength(1);
  });

  it('puts every line back when asked', async () => {
    const { harness, root } = await open();
    await typePercent(harness, root, 'Footings', '60');

    buttonNamed(root, 'Undo changes').click();
    await settle(harness.fixture);

    expect(canSave(root)).toBe(false);
    expect(slider(root, 'Footings').value).toBe('50');
    expect(percentField(root, 'Footings')!.value).toBe('50');
  });
});

describe('ProjectProgressTab: what unsaved changes do to the finish', () => {
  it('shows each figure beside what it was, as the server works it out, before anything is saved', async () => {
    const { harness, root, api } = await open();
    expect(text(root, 'app-progress-standing [role="status"]')).toBe(
      'Move a slider to see what it does to the finish.',
    );

    await typePercent(harness, root, 'Footings', '60');

    expect(text(root, '#standing-heading')).toBe('What it does to the finish');
    expect(api['preview']).toHaveBeenCalledWith(PROJECT_ID, {
      asOfDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      lines: [{ budgetLineId: FOOTINGS_ID, percentBps: 6000, note: null, expectedPercentBps: 5000 }],
    });
    expect(figures(root)).toEqual([
      'Likely finish ₱800,000.00 was ₱850,000.00',
      'Against the budget ₱900,000.00 under was ₱850,000.00 under',
      'Work done 50% was 47%',
      'Margin you keep ₱2,200,000.00 was ₱2,150,000.00',
    ]);
    expect(text(root, 'app-progress-standing [role="status"]')).toBe(
      '₱50K less than before these changes.',
    );
    expect(api['record']).not.toHaveBeenCalled();

    // Undone, the saved figures are back and nothing "was".
    buttonNamed(root, 'Undo changes').click();
    await settle(harness.fixture);
    expect(figures(root)[0]).toBe('Likely finish ₱850,000.00');
  });

  it('asks once when a slider is dragged, for where it came to rest', async () => {
    const { harness, root, api } = await open();

    for (const value of ['52', '58', '66', '70']) set(slider(root, 'Footings'), value);
    await settle(harness.fixture);

    expect(api['preview']).toHaveBeenCalledTimes(1);
    expect(api['preview']!.mock.calls[0]![1]).toMatchObject({ lines: [{ percentBps: 7000 }] });
  });

  it('keeps the last answer, dimmed, while the next one is worked out', async () => {
    const next = new Subject<typeof TRIED>();
    const preview = stub(() => next).mockReturnValueOnce(of(TRIED));
    const { harness, root } = await open({ api: { preview } });
    await typePercent(harness, root, 'Footings', '60');
    expect(root.querySelector('.sum-list.waiting')).toBeNull();

    set(slider(root, 'Footings'), '80');
    harness.detectChanges();
    expect(figures(root)[0]).toBe('Likely finish ₱800,000.00 was ₱850,000.00');
    expect(root.querySelector('.sum-list.waiting')).not.toBeNull();
    expect(text(root, 'app-progress-standing [role="status"]')).toBe('Working out the finish…');

    await vi.waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
    next.next({ ...TRIED, forecastMinor: 70000000 });
    next.complete();
    await settle(harness.fixture);
    expect(figures(root)[0]).toBe('Likely finish ₱700,000.00 was ₱850,000.00');
  });

  it('says when the finish cannot be worked out, and still saves', async () => {
    const failure = new ApiError({ status: 503, title: 'Something went wrong', detail: 'Try again.' });
    const { harness, root, api } = await open({
      api: { preview: stub(() => throwError(() => failure)) },
    });
    await typePercent(harness, root, 'Footings', '60');

    expect(text(root, 'app-progress-standing [role="status"]')).toBe(
      "The finish can't be worked out right now. You can still save.",
    );
    // The figures shown are the saved ones, so none of them says what it "was".
    expect(figures(root)[0]).toBe('Likely finish ₱850,000.00');
    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);
    expect(api['record']).toHaveBeenCalledTimes(1);
  });

  it('lets go of the last answer when the next try-out fails: it was about other changes', async () => {
    const failure = new ApiError({ status: 503, title: 'Something went wrong', detail: 'Try again.' });
    const preview = stub(() => throwError(() => failure)).mockReturnValueOnce(of(TRIED));
    const { harness, root } = await open({ api: { preview } });
    await typePercent(harness, root, 'Footings', '60');
    expect(figures(root)[0]).toBe('Likely finish ₱800,000.00 was ₱850,000.00');

    await typePercent(harness, root, 'Footings', '70');
    expect(preview).toHaveBeenCalledTimes(2);
    expect(text(root, 'app-progress-standing [role="status"]')).toBe(
      "The finish can't be worked out right now. You can still save.",
    );
    expect(figures(root)[0]).toBe('Likely finish ₱850,000.00');
  });

  it('shows what the very first update would say', async () => {
    const { harness, root } = await open({ report: untouchedFixture() });

    await typePercent(harness, root, 'Footings', '30');

    expect(figures(root)[0]).toBe('Likely finish ₱800,000.00');
    expect(text(root, 'app-progress-standing [role="status"]')).toBe(
      'This is what the first update would show.',
    );
  });
});

describe('ProjectProgressTab: on a phone', () => {
  it('leads with what is built and the likely finish on one line that opens', async () => {
    const { root } = await open({ phone: true });

    expect(text(root, 'details.standing > summary')).toBe(
      '47% built Likely finish ₱850,000.00',
    );
    expect(root.querySelector('.savebar')).toBeNull();
  });

  it('keeps saving in reach with the finish the changes lead to and how many lines changed', async () => {
    const { harness, root } = await open({ phone: true });
    await typePercent(harness, root, 'Footings', '60');

    expect(text(root, '.savebar b')).toBe('Likely finish ₱800,000.00');
    expect(text(root, '.savebar__count')).toBe('1 line changed');
    await typePercent(harness, root, 'Columns', '30');
    expect(text(root, '.savebar__count')).toBe('2 lines changed');
    expect(root.querySelectorAll('app-progress-save')).toHaveLength(1);

    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);
    expect(root.querySelector('.savebar')).toBeNull();
  });

  it('says nothing is recorded yet instead of a zero', async () => {
    const { root } = await open({ phone: true, report: untouchedFixture() });

    expect(text(root, 'details.standing > summary')).toBe('Nothing recorded yet');
  });
});

describe('ProjectProgressTab: who may change it', () => {
  it('shows the figures only, with history, to someone who can read but not record', async () => {
    const { root } = await open({ permissions: READER });

    expect(root.querySelectorAll('input').length).toBe(0);
    expect(canSave(root)).toBe(false);
    expect(text(rowOf(root, 'Footings'), '.read')).toBe('50%');
    expect(rowOf(root, 'Footings').querySelector<HTMLElement>('.bar i')!.style.width).toBe('50%');
    expect(root.querySelector('button[aria-label^="History of Footings"]')).not.toBeNull();
    // There is no slider to move, so nobody is told to move one.
    expect(text(root, 'app-progress-standing [role="status"]')).toBe('');
  });

  it('is read-only on an archived project and says why', async () => {
    const { root } = await open({ project: projectFixture({ status: 'Archived' }) });

    expect(root.querySelectorAll('input').length).toBe(0);
    expect(text(root, '#lines-heading + p')).toBe(
      "This project is archived, so progress can't be recorded.",
    );
  });
});

describe('ProjectProgressTab: history', () => {
  it('opens a line’s history in a dialog', async () => {
    const history = stub(() =>
      of({
        items: [
          {
            id: 'h1',
            asOfDate: '2026-10-20',
            percentBps: 5000,
            note: 'Poured the last footing',
            recordedBy: 'Paolo Project-Manager',
            recordedAtUtc: '2026-10-20T03:00:00Z',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    );
    const { harness, root, api } = await open({ api: { history } });

    root
      .querySelector<HTMLButtonElement>(
        'button[aria-label="History of Footings, updated 20 Oct 2026"]',
      )!
      .click();
    await settle(harness.fixture);

    expect(api['history']).toHaveBeenCalledWith(FOOTINGS_ID, 1, 10);
    const dialog = root.querySelector('app-progress-history-dialog')!;
    expect(text(dialog, '.dialog__title')).toBe('History: Footings');
    expect(text(dialog, '.history__main')).toBe('50% on 20 Oct 2026');
    expect(text(dialog, '.history__meta')).toContain('Paolo Project-Manager');
    expect(text(dialog, '.history__note')).toBe('Poured the last footing');
  });
});

describe('ProjectProgressTab: the schedule view', () => {
  const SCHEDULER = [...WRITER, Permission.scheduleRead];

  it('offers no view switch to someone who may not read the schedule', async () => {
    const { root } = await open();

    expect(root.querySelector('app-segmented-control')).toBeNull();
  });

  it('switches to the schedule through the address, reading the schedule instead of the progress report', async () => {
    const { harness, root, api, scheduleApi } = await open({ permissions: SCHEDULER });
    expect(texts(root, 'app-segmented-control button')).toEqual(['Update progress', 'Schedule']);
    expect(api.get).toHaveBeenCalledTimes(1);

    buttonNamed(root, 'Schedule').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(TestBed.inject(Router).url).toContain('view=schedule');
    expect(root.querySelector('app-schedule-view')).not.toBeNull();
    expect(root.querySelector('#lines-heading')).toBeNull();
    expect(scheduleApi.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);

    buttonNamed(root, 'Update progress').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(root.querySelector('app-schedule-view')).toBeNull();
    // Back from the schedule the report is read again: a change to the plan moves the planned value.
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('opens straight on the schedule from a shared address without reading the progress report', async () => {
    const { root, api } = await open({
      permissions: SCHEDULER,
      url: `/projects/${PROJECT_ID}/progress?view=schedule`,
    });

    expect(root.querySelector('app-schedule-view')).not.toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('keeps and saves inline edits with a second division when returning to a report that now needs paging', async () => {
    const concrete = progressFixture().divisions[0]!;
    const otherDivision = (count: number) => ({ ...manyLinesFixture(count).divisions[0]!, division: 4, name: 'Masonry' });
    const inline = progressFixture({ divisions: [concrete, otherDivision(23)] });
    const larger = progressFixture({ divisions: [concrete, otherDivision(24)] });
    const get = stub(() => of(withoutLines(larger))).mockReturnValueOnce(of(inline));
    const concretePage = new Subject<ReturnType<typeof linesPage>>();
    const lines = stub((_project, division) => division === 3
      ? concretePage
      : of(linesPage(larger, 4, 1, 40)));
    const { harness, root, api } = await open({ permissions: SCHEDULER, api: { get, lines } });
    await typePercent(harness, root, 'Footings', '70');

    buttonNamed(root, 'Schedule').click();
    await settle(harness.fixture);
    buttonNamed(root, 'Update progress').click();
    await settle(harness.fixture);
    await settle(harness.fixture);

    expect(get).toHaveBeenCalledTimes(2);
    expect(percentField(root, 'Footings')?.value).toBe('70');
    expect(unsaved(root)).toHaveLength(1);
    divisionHeads(root)[1]!.click();
    await settle(harness.fixture);
    await typePercent(harness, root, 'Line 1', '35');
    expect(unsaved(root)).toHaveLength(2);

    buttonNamed(root, 'Save progress').click();
    await settle(harness.fixture);
    expect(api.record).toHaveBeenCalledWith(PROJECT_ID, expect.objectContaining({
      lines: [
        { budgetLineId: FOOTINGS_ID, percentBps: 7000, note: null, expectedPercentBps: 5000 },
        { budgetLineId: larger.divisions[1]!.lines[0]!.budgetLineId, percentBps: 3500, note: null, expectedPercentBps: 1000 },
      ],
    }));
    concretePage.next(linesPage(larger, 3, 1, 40));
    concretePage.complete();
    await flushMicrotasks(8);
  });

  it('says when the planned value follows the schedule', async () => {
    const report = progressFixture();
    const { root } = await open({
      report: { ...report, plannedFrom: 'Schedule', earnedValue: { ...report.earnedValue, spiBps: 7900 } },
    });

    expect(texts(root, '.standing .facts li')).toContain(
      'Behind schedule: the work done is 79% of what the schedule planned by today.',
    );
  });
});
