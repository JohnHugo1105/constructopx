import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, flushMicrotasks, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { NeedsActionApi } from '../needs-action/needs-action-api';
import { actionGroup, actionRow } from '../needs-action/needs-action.fixtures';
import { TimeClockApi } from './timeclock-api';
import { TimeClockReviewPage } from './time-clock-review-page';
import { dayOf as day, dayRow as row } from './timeclock.fixtures';
import { ConfirmResult, TimeClockDayList } from './timeclock.models';

type Call = (...args: unknown[]) => Observable<unknown>;

const crew = [
  row(),
  row({
    workerId: 'w2',
    workerName: 'Ana Bautista',
    proposedOvertimeHours: 2,
    regularHours: 8,
    isClean: false,
    scanStamp: 'fp2',
    regularRecordedElsewhereHours: 4,
  }),
  row({
    workerId: 'w3',
    workerName: 'Pedro Reyes',
    lastOut: null,
    lastOutLocal: null,
    breakMinutes: 0,
    regularHours: 0,
    exceptions: ['MissingTimeOut'],
    canConfirm: false,
    isClean: false,
  }),
  row({
    workerId: 'w4',
    workerName: 'Maria Santos',
    alreadyRecorded: true,
    canConfirm: false,
    isClean: false,
  }),
];

const RIVERSIDE = { id: 'p1', name: 'Riverside Residences', status: 'Active' };
const ANNEX = { id: 'p2', name: 'Annex', status: 'Active' };

async function open(
  options: {
    url?: string;
    list?: TimeClockDayList;
    confirm?: Mock<Call>;
    permissions?: readonly string[];
    /** The project whose scans the waiting list names first, if any wait. */
    waiting?: string;
    /** Answers for the waiting list, when a test needs it to fail. */
    look?: Mock<Call>;
    projects?: readonly { id: string; name: string; status: string }[];
  } = {},
) {
  const days = vi.fn<Call>(() => of(options.list ?? day(crew)));
  const confirm =
    options.confirm ?? vi.fn<Call>(() => of<ConfirmResult>({ confirmed: ['w1'], skipped: [] }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'time-clock', component: TimeClockReviewPage },
          { path: 'time-clock/:projectId', component: TimeClockReviewPage },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: TimeClockApi,
        useValue: {
          days,
          confirm,
          projects: () => of(options.projects ?? [RIVERSIDE]),
        },
      },
      {
        provide: NeedsActionApi,
        useValue: {
          get:
            options.look ??
            (() =>
              of({
                total: options.waiting ? 1 : 0,
                groups: options.waiting
                  ? [actionGroup('time-clock-to-review', [actionRow({ id: options.waiting })], 1)]
                  : [],
              })),
        },
      },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions: options.permissions ?? [Permission.timeClockReview, Permission.projectsRead],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/time-clock/p1', TimeClockReviewPage);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, days, confirm };
}

const card = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll<HTMLElement>('.review-row')).find(
    (item) => text(item, '.review-row__name') === name,
  )!;

describe('TimeClockReviewPage', () => {
  it('opens the project whose scans have waited longest when none was chosen', async () => {
    const { root, days } = await open({
      url: '/time-clock',
      waiting: 'p2',
      projects: [RIVERSIDE, ANNEX],
    });

    expect(days).toHaveBeenCalledWith('p2', null, 1);
    expect(root.querySelector<HTMLSelectElement>('.review-bar select')!.value).toBe('p2');
  });

  it('never says that no scans wait when it could not find out', async () => {
    const failure = new ApiError({
      status: 503,
      title: 'Something went wrong',
      detail: 'Try again.',
    });
    const look = vi
      .fn<Call>(() =>
        of({
          total: 1,
          groups: [actionGroup('time-clock-to-review', [actionRow({ id: 'p2' })], 1)],
        }),
      )
      .mockReturnValueOnce(throwError(() => failure));
    const { harness, root, days } = await open({
      url: '/time-clock',
      projects: [RIVERSIDE, ANNEX],
      look,
    });

    expect(root.textContent).not.toContain('No scans wait for review');
    expect(text(root, '.alert__title')).toBe('Something went wrong');
    // A project can still be chosen by hand.
    expect(texts(root, '.review-bar option')).toContain('Annex');
    expect(days).not.toHaveBeenCalled();

    buttonNamed(root, 'Try again').click();
    await settle(harness.fixture);
    expect(days).toHaveBeenCalledWith('p2', null, 1);
  });

  it('opens the only project there is, and asks which one when several have nothing waiting', async () => {
    const only = await open({ url: '/time-clock' });
    expect(only.days).toHaveBeenCalledWith('p1', null, 1);
    TestBed.resetTestingModule();

    const { root, days } = await open({ url: '/time-clock', projects: [RIVERSIDE, ANNEX] });
    expect(text(root, '.empty__title')).toBe('No scans wait for review');
    expect(texts(root, '.review-bar option')).toEqual([
      'Choose a project',
      'Riverside Residences',
      'Annex',
    ]);
    expect(days).not.toHaveBeenCalled();
  });

  it('opens the earliest day waiting and shows each worker with the scans, hours and exceptions in words', async () => {
    const { root, days } = await open();

    expect(days).toHaveBeenCalledWith('p1', null, 1);
    const juan = card(root, 'Juan Dela Cruz');
    expect(juan.textContent).toContain('In 7:02 am, out 5:03 pm, 60 min break');
    expect(text(juan, '.review-row__hours')).toBe('8 h regular');
    expect(texts(juan, '.review-scans li span')[0]).toContain('Time in 7:02 am');
    expect(juan.textContent).toContain('Added by a supervisor: Badge left at home');

    const pedro = card(root, 'Pedro Reyes');
    expect(texts(pedro, '.chip')).toEqual(['No time out']);
    // What is wrong and what would settle it, with that step first.
    expect(text(pedro, '.review-row__problem')).toBe(
      "Clocked in at 7:02 am and never clocked out, so these hours can't be confirmed yet. Add the missing time out, or remove an extra time in.",
    );
    expect(texts(pedro, '.review-row__actions button')).toEqual(['Add the time out']);
    expect(() => buttonNamed(pedro, 'Confirm Pedro Reyes')).toThrow();

    expect(card(root, 'Ana Bautista').textContent).toContain(
      '4 regular hours are already recorded on other projects that day.',
    );
    expect(juan.textContent).not.toContain('already recorded on other projects');
    const maria = card(root, 'Maria Santos');
    expect(texts(maria, '.chip')).toEqual(['Already recorded']);
    expect(maria.classList).toContain('review-row--done');
    expect(maria.querySelector('button')).toBeNull();
    // What needs a look comes first and stands open; what is recorded comes last.
    expect(texts(root, '.review-row__name')).toEqual([
      'Ana Bautista',
      'Pedro Reyes',
      'Juan Dela Cruz',
      'Maria Santos',
    ]);
    expect(
      Array.from(root.querySelectorAll<HTMLDetailsElement>('.review-row > details')).map(
        (row) => row.open,
      ),
    ).toEqual([true, true, false, false]);
    // Hours only: no amount anywhere.
    expect(root.textContent).not.toContain('₱');
  });

  it('confirms one row, with its overtime only when the box is ticked', async () => {
    const { harness, root, confirm } = await open();
    const ana = card(root, 'Ana Bautista');
    expect(ana.textContent).toContain('Approve 2 h overtime');

    buttonNamed(ana, 'Confirm Ana Bautista').click();
    await settle(harness.fixture);
    expect(confirm).toHaveBeenLastCalledWith({
      projectId: 'p1',
      workDate: '2026-11-01',
      rows: [{ workerId: 'w2', approveOvertime: false, scanStamp: 'fp2' }],
      allClean: false,
    });

    ana.querySelector<HTMLInputElement>('.review-overtime input')!.click();
    buttonNamed(card(root, 'Ana Bautista'), 'Confirm Ana Bautista').click();
    await settle(harness.fixture);
    expect(confirm).toHaveBeenLastCalledWith({
      projectId: 'p1',
      workDate: '2026-11-01',
      rows: [{ workerId: 'w2', approveOvertime: true, scanStamp: 'fp2' }],
      allClean: false,
    });
  });

  it('counts the matching rows for the one primary action, counting a row once its overtime is approved', async () => {
    const { harness, root, confirm } = await open();

    expect(text(root, '.action-bar')).toBe('Confirm 1 worker');
    card(root, 'Ana Bautista').querySelector<HTMLInputElement>('.review-overtime input')!.click();
    await settle(harness.fixture);
    expect(text(root, '.action-bar')).toBe('Confirm 2 workers');
    expect(root.querySelectorAll('.btn--primary')).toHaveLength(1);

    buttonNamed(root, 'Confirm 2 workers').click();
    await settle(harness.fixture);
    expect(confirm).toHaveBeenLastCalledWith({
      projectId: 'p1',
      workDate: '2026-11-01',
      // Exactly the clean rows on the screen, each with the stamp of the scans that were read: never rows the person did not see.
      rows: [
        { workerId: 'w1', approveOvertime: false, scanStamp: 'fp1' },
        { workerId: 'w2', approveOvertime: true, scanStamp: 'fp2' },
      ],
      allClean: false,
    });
  });

  it('says which workers were not confirmed and why', async () => {
    const confirm = vi.fn<Call>(() =>
      of<ConfirmResult>({
        confirmed: [],
        skipped: [
          {
            workerId: 'w1',
            workerName: 'Juan Dela Cruz',
            reason: 'Juan Dela Cruz already has attendance on Riverside Residences for 1 Nov 2026.',
          },
        ],
      }),
    );
    const { harness, root } = await open({ confirm });

    buttonNamed(card(root, 'Juan Dela Cruz'), 'Confirm Juan Dela Cruz').click();
    await settle(harness.fixture);
    await flushMicrotasks();
    await settle(harness.fixture);

    expect(text(root, '.alert__title')).toBe("Some workers weren't confirmed");
    expect(text(root, '.review-skip')).toBe(
      'Juan Dela Cruz: Juan Dela Cruz already has attendance on Riverside Residences for 1 Nov 2026.',
    );
  });

  it('leads to the earliest day still waiting when another day is shown, and offers nothing to confirm on an archived project', async () => {
    const list = day([row()], {
      workDate: '2026-11-02',
      projectArchived: true,
      summary: {
        projectId: 'p1',
        daysWaiting: 3,
        rowsWaiting: 9,
        rowsWithExceptions: 1,
        earliestDate: '2026-10-30',
      },
    });
    const { root } = await open({ list, url: '/time-clock/p1?date=2026-11-02' });

    expect(texts(root, '.alert__title')).toEqual([
      'This project is archived',
      'Scans wait for review on 3 days, from 30 Oct 2026',
    ]);
    expect(buttonNamed(root, 'Go to 30 Oct 2026')).toBeTruthy();
    expect(root.querySelector('.action-bar')).toBeNull();
    expect(root.querySelector('.review-row__actions')).toBeNull();
  });

  it('shows the badges and import only to people who issue badges', async () => {
    const { root } = await open();
    expect(() => buttonNamed(root, 'Badges')).toThrow();
    expect(() => buttonNamed(root, 'Import a file')).toThrow();
  });
});
