import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { settle, text, texts } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { actionGroup, actionRow } from '../needs-action/needs-action.fixtures';
import { NeedsActionGroup } from '../needs-action/needs-action.models';
import { WorkforceApi } from '../workforce/workforce-api';
import { HoursLead } from './hours-lead';
import { TimeClockApi } from './timeclock-api';
import { dayOf, dayRow } from './timeclock.fixtures';
import { TimeClockDayList } from './timeclock.models';

const toReview = actionGroup('time-clock-to-review', [
  actionRow({ id: 'p1', label: 'Riverside Residences', detail: '4 workers for Sun 1 Nov' }),
]);
const notRecorded = (...names: string[]) =>
  actionGroup(
    'attendance-not-recorded',
    names.map((label, index) => actionRow({ id: `p${index + 1}`, label })),
  );

async function open(
  groups: readonly NeedsActionGroup[] | null,
  answer: () => Observable<TimeClockDayList> = () => of(dayOf([dayRow()])),
  company: { readonly workers?: number; readonly permissions?: readonly string[] } = {},
) {
  const days = vi.fn(answer);
  const crew = vi.fn(() => of(pageOf([], company.workers ?? 12)));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: TimeClockApi, useValue: { days } },
      { provide: WorkforceApi, useValue: { list: crew } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['HrOfficer'],
    permissions: company.permissions ?? [Permission.workforceRead, Permission.workforceManage],
  });
  const fixture = TestBed.createComponent(HoursLead);
  fixture.componentRef.setInput('groups', groups);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, days, crew };
}
const action = (root: HTMLElement) => root.querySelector<HTMLAnchorElement>('.actions a');

const juan = dayRow();
const jose = dayRow({
  workerId: 'w2',
  workerName: 'Jose Garcia',
  lastOutLocal: null,
  lastOut: null,
  regularHours: 0,
  exceptions: ['MissingTimeOut'],
});
const ana = dayRow({ workerId: 'w3', workerName: 'Ana Bautista', proposedOvertimeHours: 1.5 });
const pedro = dayRow({
  workerId: 'w4',
  workerName: 'Pedro Reyes',
  exceptions: ['NotPostedHere'],
});

describe('HoursLead', () => {
  it('names the one person whose hours need a look, and says the others are complete', async () => {
    const { root, days, crew } = await open([toReview], () => of(dayOf([juan, jose, ana])));

    expect(days).toHaveBeenCalledWith('p1', null);
    expect(crew).not.toHaveBeenCalled();
    expect(text(root, 'h2')).toBe('Jose Garcia has no time out');
    expect(text(root, '.text')).toBe('The other 2 workers’ hours are complete.');
    expect(texts(root, '.strip span')).toEqual(['Riverside Residences', 'Sun, 1 Nov 2026']);
    expect(action(root)!.textContent!.trim()).toBe('Review these hours');
    expect(action(root)!.getAttribute('href')).toBe('/time-clock/p1');
  });

  it('puts the odd ones first and says each day in words beside its bar', async () => {
    const { root } = await open([toReview], () => of(dayOf([juan, jose, ana])));

    expect(texts(root, '.name')).toEqual(['Jose Garcia', 'Juan Dela Cruz', 'Ana Bautista']);
    expect(texts(root, '.hours')).toEqual(['No time out', '8 h', '9.5 h']);
    expect(texts(root, '.visually-hidden')).toContain('In 7:02 am, out 5:03 pm, 60 min break');
    expect(texts(root, '.visually-hidden').join()).toContain('has no time out');
  });

  it('counts several of them, or says everyone is ready', async () => {
    const several = await open([toReview], () => of(dayOf([juan, jose, ana, pedro])));
    expect(text(several.root, 'h2')).toBe('2 of 4 workers need a closer look');
    TestBed.resetTestingModule();

    const ready = await open([toReview], () => of(dayOf([juan, ana])));
    expect(text(ready.root, 'h2')).toBe('Hours of 2 workers are ready to confirm');
    expect(text(ready.root, '.text')).toBe('Everyone has a time in and a time out.');
  });

  it('leaves out who is recorded already, and moves on once everyone is', async () => {
    const recorded = { ...pedro, alreadyRecorded: true };
    const some = await open([toReview], () => of(dayOf([juan, recorded, ana])));
    expect(text(some.root, 'h2')).toBe('Hours of 2 workers are ready to confirm');
    expect(texts(some.root, '.name')).toEqual(['Juan Dela Cruz', 'Ana Bautista']);
    TestBed.resetTestingModule();

    // Somebody finished the day after the waiting list was read.
    const done = await open([toReview], () => of(dayOf([recorded])));
    expect(text(done.root, 'h2')).toBe('Time clock hours are waiting to be confirmed');
  });

  it('claims nothing about the workers of a big crew it has not read', async () => {
    const { root } = await open([toReview], () => of(dayOf([juan, jose, pedro], { total: 130 })));

    expect(text(root, 'h2')).toBe('At least 2 of 130 workers need a closer look');
    expect(text(root, '.text')).toBe('127 more on the review page.');
    TestBed.resetTestingModule();

    const one = await open([toReview], () => of(dayOf([juan, jose], { total: 130 })));
    expect(text(one.root, 'h2')).toBe('Jose Garcia has no time out');
    expect(text(one.root, '.text')).not.toContain('complete');
  });

  it('keeps a big crew short, and says how many more there are and how many days wait', async () => {
    const crew = Array.from({ length: 9 }, (_, index) =>
      dayRow({ workerId: `w${index}`, workerName: `Worker ${index}` }),
    );
    const { root } = await open([toReview], () =>
      of(
        dayOf(crew, {
          total: 9,
          summary: {
            projectId: 'p1',
            daysWaiting: 3,
            rowsWaiting: 70,
            rowsWithExceptions: 0,
            earliestDate: '2026-10-30',
          },
        }),
      ),
    );

    expect(root.querySelectorAll('.name')).toHaveLength(6);
    expect(text(root, '.text')).toBe(
      'Everyone has a time in and a time out. 3 more on the review page.',
    );
    expect(texts(root, '.strip span')).toContain('3 days waiting');
  });

  it('says yesterday is missing when nobody clocks in with the time clock', async () => {
    const one = await open([notRecorded('Harbor Warehouse')]);
    expect(text(one.root, 'h2')).toBe('Yesterday’s hours are not recorded');
    expect(texts(one.root, '.strip span')).toEqual(['Harbor Warehouse']);
    expect(action(one.root)!.getAttribute('href')).toBe('/projects/p1/team');
    expect(one.days).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const two = await open([notRecorded('Harbor Warehouse', 'Riverside Residences')]);
    expect(texts(two.root, '.strip span')).toEqual(['2 projects']);
  });

  it('says hours are up to date only when nothing waits', async () => {
    const { root } = await open([]);

    expect(text(root, 'h2')).toBe('Hours are recorded up to yesterday');
    expect(action(root)).toBeNull();
  });

  it('starts with the first worker in a company that has none', async () => {
    const { root } = await open([], undefined, { workers: 0 });
    expect(text(root, 'h2')).toBe('No workers yet');
    expect(action(root)!.getAttribute('href')).toBe('/workers/new');
    TestBed.resetTestingModule();

    const reader = await open([], undefined, {
      workers: 0,
      permissions: [Permission.workforceRead],
    });
    expect(text(reader.root, 'h2')).toBe('No workers yet');
    expect(action(reader.root)).toBeNull();
  });

  it('still leads to the hours that wait when their day cannot be read', async () => {
    const { root } = await open([toReview], () =>
      throwError(
        () => new ApiError({ status: 500, title: 'Something went wrong', detail: 'Try again.' }),
      ),
    );

    expect(text(root, 'h2')).toBe('Time clock hours are waiting to be confirmed');
    expect(root.querySelector('.day')).toBeNull();
    expect(action(root)!.getAttribute('href')).toBe('/time-clock/p1');
  });

  it('keeps its place while the waiting list loads', async () => {
    const { root } = await open(null);

    expect(root.querySelector('section')!.getAttribute('aria-busy')).toBe('true');
  });
});
