import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { SessionState } from '../../../core/session/session-state';
import { addDays, todayIn } from '../../../shared/presentation/business-time';
import { buttonNamed, settle, text, texts } from '../../../testing/dom';
import { VIEWER_PERMISSIONS, signInForTest } from '../../../testing/session-fixture';
import { ProjectContext } from '../../projects/project-context';
import { Project } from '../../projects/projects.models';
import { HR_PERMISSIONS, entry, sheet, validationError } from '../workforce.fixtures';
import { WorkforceApi } from '../workforce-api';
import { AttendanceSheet } from '../workforce.models';
import { ProjectTeamTab } from './project-team-tab';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const today = todayIn('Asia/Manila');

const project: Project = {
  id: 'p1',
  name: 'Riverside Residences',
  client: null,
  location: null,
  contractPriceMinor: null,
  startDate: '2026-03-01',
  targetEndDate: null,
  status: 'Active',
  archiveReason: null,
  archiveNote: null,
  archivedAtUtc: null,
  subProjects: [],
  version: 1,
};

const threeCrew: AttendanceSheet = sheet({
  workDate: today,
  crewWithoutEntry: [
    { id: 'w1', fullName: 'Ana Bautista', employeeNumber: 'W-005', status: 'Active' },
    { id: 'w2', fullName: 'Juan Dela Cruz', employeeNumber: 'W-001', status: 'Active' },
    { id: 'w3', fullName: 'Jose Garcia', employeeNumber: 'W-004', status: 'Active' },
  ],
});

interface Options {
  readonly permissions?: readonly string[];
  readonly project?: Project;
  readonly sheet?: AttendanceSheet;
  readonly api?: Record<string, Mock<Call>>;
  readonly hoursPerDay?: number;
}

async function open(options: Options = {}) {
  const loadSheet = stub((projectId, date) => {
    void projectId;
    return of({ ...(options.sheet ?? threeCrew), workDate: date as string });
  });
  const api: Record<string, Mock<Call> | (() => Observable<unknown>)> = {
    sheet: loadSheet,
    hoursPerDay: () => of(options.hoursPerDay ?? 8),
    recordDay: stub(() => of([])),
    reviseAttendance: stub(() => of(entry())),
    voidAttendance: stub(() => of(entry())),
    ...options.api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: WorkforceApi, useValue: api },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions: options.permissions ?? HR_PERMISSIONS,
  });
  TestBed.inject(ProjectContext).replace(options.project ?? project);
  const fixture = TestBed.createComponent(ProjectTeamTab);
  await settle(fixture);
  return {
    fixture,
    root: fixture.nativeElement as HTMLElement,
    api: api as Record<string, Mock<Call>>,
    loadSheet,
  };
}

const lines = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('li.line--draft'));
const hours = (line: HTMLElement, which: 'Regular' | 'Overtime') =>
  line.querySelector<HTMLInputElement>(`app-hours-field input[aria-label^="${which} hours"]`)!;
const setHours = (line: HTMLElement, which: 'Regular' | 'Overtime', value: string) => {
  const input = hours(line, which);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
/** The day starts with one question; the person chooses to go through the workers one at a time. */
async function oneByOne(root: HTMLElement, fixture: ComponentFixture<unknown>): Promise<void> {
  buttonNamed(root, 'Record one by one').click();
  await settle(fixture);
}
/** Opens workers' rows to their hours. */
async function openRows(
  fixture: ComponentFixture<unknown>,
  ...rows: readonly HTMLElement[]
): Promise<void> {
  for (const row of rows) buttonNamed(row, 'Change').click();
  await settle(fixture);
}
const chipOf = (line: HTMLElement) => text(line, '.person__end app-status-chip');
const errorsIn = (line: HTMLElement) => texts(line, '.field__error');
const chooseDay = (root: HTMLElement, date: string) => {
  const input = root.querySelector<HTMLInputElement>('input[type="date"]')!;
  input.value = date;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

// Hours typed and not saved are kept on the device; one test's must not be offered to the next.
beforeEach(() => localStorage.clear());

describe('ProjectTeamTab daily sheet', () => {
  it('starts on today in the company time zone, with one question that records everyone’s usual day', async () => {
    const { root, fixture, api, loadSheet } = await open({ hoursPerDay: 10 });

    expect(loadSheet).toHaveBeenCalledWith('p1', today);
    expect(root.querySelector<HTMLInputElement>('input[type="date"]')!.value).toBe(today);
    expect(text(root, '#todo-heading')).toBe('3 workers not recorded yet');
    expect(text(root, '.ask b')).toBe('Did everyone work a full day?');
    // Who "everyone" is can be read under the question; the hours are not asked for yet.
    expect(texts(root, '.person__name')).toEqual(['Ana Bautista', 'Juan Dela Cruz', 'Jose Garcia']);
    expect(root.querySelector('app-hours-field')).toBeNull();
    expect(root.querySelector('.save-bar')).toBeNull();

    buttonNamed(root, 'Yes, a full day for all 3').click();
    await settle(fixture);

    // The company's day, not a fixed eight hours.
    expect(api['recordDay']!.mock.calls[0]![0]).toMatchObject({
      projectId: 'p1',
      workDate: today,
      entries: ['w1', 'w2', 'w3'].map((workerId) => ({
        workerId,
        regularHours: 10,
        overtimeHours: 0,
        remarks: null,
      })),
    });
    expect(loadSheet).toHaveBeenCalledTimes(2);
  });

  it('goes through the crew one at a time when the day was not the same for everyone', async () => {
    const { root, fixture } = await open({ hoursPerDay: 10 });
    await oneByOne(root, fixture);

    expect(root.querySelector('.ask')).toBeNull();
    expect(lines(root).map(chipOf)).toEqual(['Full day', 'Full day', 'Full day']);
    expect(text(root, '.save-bar__summary')).toBe('3 workers will be recorded.');

    const [ana, juan] = lines(root) as [HTMLElement, HTMLElement];
    await openRows(fixture, ana, juan);
    expect(hours(ana, 'Regular').value).toBe('10');
    expect(hours(ana, 'Overtime').value).toBe('0');

    buttonNamed(ana, 'Half day').click();
    buttonNamed(juan, 'Did not work').click();
    await settle(fixture);
    expect(hours(ana, 'Regular').value).toBe('5');
    // Someone who did not work has no hours to enter.
    expect(juan.querySelector('app-hours-field')).toBeNull();
    expect(lines(root).map(chipOf)).toEqual(['Half day', 'Did not work', 'Full day']);
  });

  it('asks about the one worker, or the others, who are left', async () => {
    const one = await open({
      sheet: sheet({ workDate: today, crewWithoutEntry: threeCrew.crewWithoutEntry.slice(0, 1) }),
    });
    expect(text(one.root, '.ask b')).toBe('Did Ana Bautista work a full day?');
    expect(texts(one.root, '.ask button')).toEqual(['Yes, a full day', 'Enter the hours']);
    TestBed.resetTestingModule();

    const rest = await open({
      sheet: sheet({
        workDate: today,
        crewWithoutEntry: threeCrew.crewWithoutEntry.slice(1),
        entries: [entry({ id: 'e1', workerId: 'w1', workerName: 'Ana Bautista' })],
        totalRegularHours: 8,
      }),
    });
    expect(text(rest.root, '.ask b')).toBe('Did everyone else work a full day?');
    expect(texts(rest.root, '.ask button')).toEqual([
      'Yes, a full day for the other 2',
      'Record one by one',
    ]);
  });

  it('refuses a day that has not happened yet: it is not asked of the server and recording is switched off', async () => {
    const { root, fixture, loadSheet } = await open();
    expect(root.querySelector<HTMLInputElement>('input[type="date"]')!.max).toBe(today);
    loadSheet.mockClear();

    chooseDay(root, addDays(today, 1)!);
    await settle(fixture);

    expect(loadSheet).not.toHaveBeenCalled();
    expect(text(root, '.alert__title')).toBe("That day hasn't happened yet");
    expect(root.querySelector('.person')).toBeNull();
    expect(root.querySelector('.save-bar')).toBeNull();

    // One tap brings the person back to today, and the sheet is asked for again.
    buttonNamed(root, 'Go to today').click();
    await settle(fixture);
    expect(loadSheet).toHaveBeenCalledWith('p1', today);
    expect(texts(root, 'app-crew-to-record .person__name')).toHaveLength(3);
  });

  it('asks for an earlier day when the person chooses one', async () => {
    const { root, fixture, loadSheet } = await open();
    const earlier = addDays(today, -3)!;

    chooseDay(root, earlier);
    await settle(fixture);

    expect(loadSheet).toHaveBeenLastCalledWith('p1', earlier);
    expect(buttonNamed(root, 'Today')).toBeTruthy();
  });

  it('records those who worked in one request, then asks for the sheet again', async () => {
    const { root, fixture, api, loadSheet } = await open();
    await oneByOne(root, fixture);
    const [first, second] = lines(root) as [HTMLElement, HTMLElement];
    await openRows(fixture, first, second);
    buttonNamed(first, 'Did not work').click();
    setHours(second, 'Overtime', '2.5');
    await settle(fixture);
    expect(chipOf(second)).toBe('Full day + 2.5 h overtime');
    expect(text(root, '.save-bar__summary')).toBe(
      '2 workers will be recorded. 1 marked as not working.',
    );

    buttonNamed(root, 'Save the day').click();
    await settle(fixture);

    expect(api['recordDay']).toHaveBeenCalledTimes(1);
    const sent = api['recordDay']!.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      projectId: 'p1',
      subProjectId: null,
      workDate: today,
      entries: [
        { workerId: 'w2', regularHours: 8, overtimeHours: 2.5, remarks: null },
        { workerId: 'w3', regularHours: 8, overtimeHours: 0, remarks: null },
      ],
    });
    expect(loadSheet).toHaveBeenCalledTimes(2);
  });

  it('offers hours typed earlier instead of asking about a full day, and asks again once they are thrown away', async () => {
    const first = await open();
    await oneByOne(first.root, first.fixture);
    await openRows(first.fixture, lines(first.root)[0]!);
    setHours(lines(first.root)[0]!, 'Regular', '6');
    await settle(first.fixture);
    TestBed.resetTestingModule();

    // The same day opened again: a full day for all would write over what was typed.
    const { root, fixture } = await open();
    expect(root.querySelector('.ask')).toBeNull();
    expect(root.querySelector('app-draft-banner')).not.toBeNull();

    buttonNamed(root, 'Discard').click();
    await settle(fixture);
    expect(text(root, '.ask b')).toBe('Did everyone work a full day?');
  });

  it('says that nothing is left to save once everyone is marked as away', async () => {
    const { root, fixture } = await open();
    await oneByOne(root, fixture);
    await openRows(fixture, ...lines(root));
    for (const line of lines(root)) buttonNamed(line, 'Did not work').click();
    await settle(fixture);

    expect(root.querySelector('.save-bar')).toBeNull();
    expect(text(root, '[aria-live="polite"]')).toBe(
      '0 workers will be recorded. 3 marked as not working. Change a worker above to record their hours.',
    );
  });

  it('keeps the request id when a save fails and makes a new one after a save succeeds', async () => {
    const recordDay = stub(() => of([]));
    recordDay.mockReturnValueOnce(
      throwError(() => validationError({ 'entries[0].regularHours': ['Too many.'] })),
    );
    const { root, fixture } = await open({ api: { recordDay } });
    const idOf = (call: number) =>
      (recordDay.mock.calls[call]![0] as { clientRequestId: string }).clientRequestId;
    await oneByOne(root, fixture);

    buttonNamed(root, 'Save the day').click();
    await settle(fixture);
    buttonNamed(root, 'Save the day').click();
    await settle(fixture);
    // The first save failed, so nothing was recorded: the retry carries the same id and cannot record the day twice.
    expect(recordDay).toHaveBeenCalledTimes(2);
    expect(idOf(1)).toBe(idOf(0));

    // That one succeeded. The next save of this sheet carries a fresh id.
    buttonNamed(root, 'Save the day').click();
    await settle(fixture);
    expect(recordDay).toHaveBeenCalledTimes(3);
    expect(idOf(2)).not.toBe(idOf(1));
    expect(idOf(2).length).toBeLessThanOrEqual(40);
  });

  it('shows entries[i].field errors on the right worker, counting only the workers that were sent', async () => {
    const recordDay = stub(() =>
      throwError(() =>
        validationError({
          // Ana is ticked off, so position 0 is Juan and position 1 is Jose.
          'entries[0].overtimeHours': ['A day has 24 hours. Check the hours entered.'],
          'entries[1].regularHours': [
            'Regular hours are at most 8 a day. Enter the rest as overtime.',
          ],
          'entries[1].workerId': ['Jose Garcia already has attendance on Riverside Residences.'],
        }),
      ),
    );
    const { root, fixture } = await open({ api: { recordDay } });
    await oneByOne(root, fixture);
    const [ana, juan, jose] = lines(root) as [HTMLElement, HTMLElement, HTMLElement];
    await openRows(fixture, ana);
    buttonNamed(ana, 'Did not work').click();
    await settle(fixture);
    expect(juan.querySelector('app-hours-field')).toBeNull();

    buttonNamed(root, 'Save the day').click();
    await settle(fixture);

    // The rows at fault open by themselves.
    expect(errorsIn(juan)).toEqual(['A day has 24 hours. Check the hours entered.']);
    expect(errorsIn(jose)).toEqual([
      'Regular hours are at most 8 a day. Enter the rest as overtime.',
      'Jose Garcia already has attendance on Riverside Residences.',
    ]);
    expect(errorsIn(ana)).toEqual([]);
    // The keyboard (and the screen) go to the first box with a problem.
    expect(document.activeElement).toBe(hours(juan, 'Overtime'));
    expect(hours(juan, 'Overtime').getAttribute('aria-invalid')).toBe('true');
    expect(hours(jose, 'Regular').getAttribute('aria-invalid')).toBe('true');
    // Nothing the person entered was lost, and a message goes away when its line is touched.
    expect(hours(jose, 'Regular').value).toBe('8');
    setHours(jose, 'Regular', '6');
    await settle(fixture);
    expect(errorsIn(jose)).toEqual([]);
  });

  it('shows a message about the whole day above the lines', async () => {
    const recordDay = stub(() =>
      throwError(() => validationError({ workDate: ["The work date can't be in the future."] })),
    );
    const { root, fixture } = await open({ api: { recordDay } });

    buttonNamed(root, 'Yes, a full day for all 3').click();
    await settle(fixture);

    expect(text(root, 'app-alert')).toContain("The work date can't be in the future.");
    // The one-tap answer is not offered again until the problem is gone; the day can still be saved.
    expect(root.querySelector('.ask')).toBeNull();
    expect(buttonNamed(root, 'Save the day')).toBeTruthy();
  });

  it('does not send a blank box: it says which one and what to do', async () => {
    const { root, fixture, api } = await open();
    await oneByOne(root, fixture);
    const [first] = lines(root) as [HTMLElement];
    await openRows(fixture, first);

    setHours(first, 'Regular', '');
    buttonNamed(root, 'Save the day').click();
    await settle(fixture);

    expect(api['recordDay']).not.toHaveBeenCalled();
    expect(errorsIn(first)).toEqual(['Enter the regular hours, or 0 if there are none.']);
  });

  it('stops regular hours above the company day', async () => {
    const { root, fixture, api } = await open({ hoursPerDay: 8 });
    await oneByOne(root, fixture);
    const [first] = lines(root) as [HTMLElement];
    await openRows(fixture, first);

    setHours(first, 'Regular', '9');
    buttonNamed(root, 'Save the day').click();
    await settle(fixture);

    expect(api['recordDay']).not.toHaveBeenCalled();
    expect(errorsIn(first)[0]).toContain('at most 8 a day');
  });

  it('asks before leaving a day with unsaved hours, and keeps them if the person says so', async () => {
    const { root, fixture, loadSheet } = await open();
    await oneByOne(root, fixture);
    await openRows(fixture, lines(root)[0]!);
    setHours(lines(root)[0]!, 'Regular', '6');
    loadSheet.mockClear();

    chooseDay(root, addDays(today, -2)!);
    await settle(fixture);
    expect(text(root, 'app-confirm-dialog .dialog__title')).toBe('Leave this day without saving?');
    expect(loadSheet).not.toHaveBeenCalled();

    buttonNamed(root, 'Keep editing').click();
    await settle(fixture);
    expect(root.querySelector<HTMLInputElement>('input[type="date"]')!.value).toBe(today);
    expect(hours(lines(root)[0]!, 'Regular').value).toBe('6');

    chooseDay(root, addDays(today, -2)!);
    await settle(fixture);
    buttonNamed(root, 'Discard and open that day').click();
    await settle(fixture);
    expect(loadSheet).toHaveBeenCalledWith('p1', addDays(today, -2));
  });
});

describe('ProjectTeamTab recorded entries', () => {
  const recorded = sheet({
    workDate: today,
    crewWithoutEntry: [],
    entries: [
      entry({
        id: 'e1',
        workerId: 'w1',
        workerName: 'Ana Bautista',
        employeeNumber: 'W-005',
        overtimeHours: 1.5,
        version: 3,
      }),
      entry({
        id: 'e2',
        workerId: 'w2',
        workerName: 'Juan Dela Cruz',
        isLocked: true,
        payrollRunId: 'run-1',
      }),
    ],
    totalRegularHours: 16,
    totalOvertimeHours: 1.5,
  });

  it('shows a locked entry as being in a payroll run, with no way to change or remove it', async () => {
    const { root } = await open({ sheet: recorded });

    const rows = Array.from(root.querySelectorAll<HTMLElement>('li.line--saved'));
    expect(rows).toHaveLength(2);
    // Recorded hours need no badge of their own: only a lock is worth saying.
    expect(rows[0]!.querySelector('app-status-chip')).toBeNull();
    expect(texts(rows[0]!, 'button')).toEqual(['Change']);
    expect(text(rows[1]!, 'app-status-chip')).toBe('In a payroll run');
    expect(texts(rows[1]!, 'button')).toEqual([]);
    expect(text(rows[1]!, '.worked')).toBe('8 h');
    expect(text(root, '#saved-heading + p')).toBe('2 workers recorded: 16 h + 1.5 h overtime');
    expect(text(root, '[aria-labelledby="saved-heading"] .rows__note')).toContain(
      "can't be changed",
    );
    // Everyone has been recorded, so there is no more to do: no save bar, and a line that says so.
    expect(root.querySelector('.save-bar')).toBeNull();
    expect(text(root, '.all-done')).toContain('Everyone posted here has been recorded');
  });

  it('names the holiday of the day and marks a rest day or holiday per worker, with the night hours', async () => {
    const holiday = sheet({
      ...recorded,
      holidayName: 'Founders day',
      holidayType: 'Regular',
      entries: [
        entry({
          id: 'e1',
          workerId: 'w1',
          workerName: 'Ana Bautista',
          dayType: 'RegularHoliday',
          nightHours: 3,
          version: 3,
        }),
        entry({ id: 'e2', workerId: 'w2', workerName: 'Juan Dela Cruz', dayType: 'Ordinary' }),
      ],
    });
    const { root } = await open({ sheet: holiday });

    expect(text(root, '.holiday-line')).toBe('Regular holiday: Founders day');
    const rows = Array.from(root.querySelectorAll<HTMLElement>('li.line--saved'));
    expect(text(rows[0]!, 'app-status-chip')).toBe('Regular holiday');
    expect(text(rows[0]!, '.worked')).toBe('8 h, 3 h at night');
    expect(rows[1]!.querySelector('app-status-chip')).toBeNull();
  });

  it('sends the night hours typed when a saved entry is changed', async () => {
    const reviseAttendance = stub(() => of(entry()));
    const { root, fixture, api } = await open({ sheet: recorded, api: { reviseAttendance } });
    const row = root.querySelector<HTMLElement>('li.line--saved')!;

    buttonNamed(row, 'Change').click();
    await settle(fixture);
    const night = row.querySelector<HTMLInputElement>('input[aria-label^="Night hours"]')!;
    night.value = '2';
    night.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(row, 'Save hours').click();
    await settle(fixture);

    expect(api['reviseAttendance']).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ nightHours: 2, version: 3 }),
    );
  });

  it('changes the hours of a saved entry with its own version, and shows the API’s message under the box', async () => {
    const reviseAttendance = stub(() =>
      throwError(() =>
        validationError({ overtimeHours: ['A day has 24 hours. Check the hours entered.'] }),
      ),
    );
    const { root, fixture, api } = await open({ sheet: recorded, api: { reviseAttendance } });
    const row = root.querySelector<HTMLElement>('li.line--saved')!;

    buttonNamed(row, 'Change').click();
    await settle(fixture);
    const overtime = row.querySelector<HTMLInputElement>('input[aria-label^="Overtime"]')!;
    overtime.value = '23';
    overtime.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(row, 'Save hours').click();
    await settle(fixture);

    expect(api['reviseAttendance']).toHaveBeenCalledWith('e1', {
      subProjectId: null,
      regularHours: 8,
      overtimeHours: 23,
      nightHours: 0,
      remarks: null,
      version: 3,
    });
    expect(texts(row, '.field__error')).toEqual(['A day has 24 hours. Check the hours entered.']);
    // The person can step out of it.
    buttonNamed(row, 'Cancel').click();
    await settle(fixture);
    expect(text(row, '.worked')).toBe('8 h + 1.5 h overtime');
  });

  it('voids an entry only with a reason', async () => {
    const { root, fixture, api } = await open({ sheet: recorded });
    const row = root.querySelector<HTMLElement>('li.line--saved')!;

    buttonNamed(row, 'Change').click();
    await settle(fixture);
    buttonNamed(row, 'Void this entry').click();
    await settle(fixture);
    buttonNamed(root, 'Void entry').click();
    await settle(fixture);
    expect(api['voidAttendance']).not.toHaveBeenCalled();
    expect(text(root, 'app-void-attendance-dialog .field__error')).toBe(
      'Say why the entry is being voided.',
    );

    const reason = root.querySelector<HTMLTextAreaElement>('app-void-attendance-dialog textarea')!;
    reason.value = 'Entered on the wrong day';
    reason.dispatchEvent(new Event('input', { bubbles: true }));
    buttonNamed(root, 'Void entry').click();
    await settle(fixture);

    expect(api['voidAttendance']).toHaveBeenCalledWith('e1', {
      reason: 'Entered on the wrong day',
      version: 3,
    });
    expect(root.querySelector('app-void-attendance-dialog')).toBeNull();
  });
});

describe('ProjectTeamTab for people who cannot record', () => {
  it('is read-only on an archived project, which the project page already says', async () => {
    const { root } = await open({
      project: { ...project, status: 'Archived' },
      sheet: sheet({
        workDate: today,
        entries: [entry({ workerId: 'w2', workerName: 'Juan Dela Cruz' })],
        crewWithoutEntry: [
          { id: 'w1', fullName: 'Ana Bautista', employeeNumber: 'W-005', status: 'Active' },
        ],
        totalRegularHours: 8,
      }),
    });

    expect(root.querySelector('app-alert')).toBeNull();
    expect(root.querySelector('app-hours-field')).toBeNull();
    expect(root.querySelector('.save-bar')).toBeNull();
    expect(texts(root, 'li.line--saved button')).toEqual([]);
    // The crew still shows, and so do the hours already recorded.
    expect(texts(root, 'app-crew-to-record .person__name')).toEqual(['Ana Bautista']);
    expect(texts(root, 'li.line--saved .person__name')).toEqual(['Juan Dela Cruz']);
  });

  it('is read-only for a person without the right to record attendance', async () => {
    const { root } = await open({ permissions: VIEWER_PERMISSIONS });

    expect(root.querySelector('app-hours-field')).toBeNull();
    expect(root.querySelector('.save-bar')).toBeNull();
    expect(texts(root, 'app-crew-to-record .person__name')).toEqual([
      'Ana Bautista',
      'Juan Dela Cruz',
      'Jose Garcia',
    ]);
    expect(texts(root, 'app-crew-to-record button, .ask button')).toEqual([]);
    // One plain line says nothing is recorded; it is not repeated on every worker, where it would read as a task.
    expect(root.textContent).toContain('No attendance recorded for this day yet');
    expect(root.textContent).not.toContain('No hours recorded');
    expect(root.textContent).not.toContain('workers not recorded yet');
  });

  it('says plainly when no one is posted to the project that day', async () => {
    const { root } = await open({
      sheet: sheet({ workDate: today, crewWithoutEntry: [], entries: [] }),
    });

    expect(text(root, 'app-empty-state')).toContain('No one is posted here on');
    expect(buttonNamed(root, 'Go to workers').getAttribute('href')).toBe('/workers');
  });
});
