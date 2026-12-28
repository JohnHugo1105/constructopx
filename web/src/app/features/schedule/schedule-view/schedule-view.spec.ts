import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../../core/api/api-error';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { buttonNamed, settle, text, texts, type } from '../../../testing/dom';
import { signInForTest } from '../../../testing/session-fixture';
import { PROJECT_ID, projectFixture } from '../../costing/testing/costing-fixtures';
import { ProjectContext } from '../../projects/project-context';
import { ProjectsApi } from '../../projects/projects-api';
import { Project } from '../../projects/projects.models';
import { ScheduleApi } from '../schedule-api';
import { Schedule, ScheduleCurve } from '../schedule.models';
import { OFFICE_LINE, curveFixture, scheduleFixture } from '../testing/schedule-fixtures';
import { ScheduleView } from './schedule-view';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

interface Options {
  readonly project?: Project;
  readonly permissions?: readonly string[];
  readonly schedule?: Schedule;
  readonly curve?: ScheduleCurve;
  readonly api?: Record<string, Mock<Call>>;
}

const READER = [Permission.projectsRead, Permission.progressRead, Permission.scheduleRead];
const PLANNER = [...READER, Permission.scheduleWrite];

async function open(options: Options = {}) {
  const schedule = options.schedule ?? scheduleFixture();
  const api = {
    get: stub(() => of(schedule)),
    curve: stub(() => of(options.curve ?? curveFixture())),
    create: stub(() => of(schedule)),
    update: stub(() => of(schedule)),
    remove: stub(() => of(schedule)),
    setBaseline: stub(() => of({ ...schedule, baselineSetAtUtc: '2026-11-02T02:00:00Z' })),
    ...options.api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: ProjectsApi, useValue: {} },
      { provide: ScheduleApi, useValue: api },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions: options.permissions ?? PLANNER,
  });
  TestBed.inject(ProjectContext).replace(options.project ?? projectFixture());
  const fixture = TestBed.createComponent(ScheduleView);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, api };
}

const dialog = () => document.querySelector<HTMLDialogElement>('dialog')!;

describe('ScheduleView: the plan', () => {
  it('lists each activity with its dates, percent, budget and a state in words', async () => {
    const { root } = await open();

    expect(texts(root, '.activity__name')).toEqual(['Foundations', 'Masonry walls', 'Floor tiles']);
    // Floor tiles are planned for later: calling them "On track" would say more than is known.
    expect(texts(root, '.activity app-status-chip')).toEqual(['Done', 'Behind', 'Not started']);
    expect(texts(root, '.activity__state b')).toEqual(['100% done', '40% done', '0% done']);
    expect(texts(root.querySelector('.activity')!, '.activity__text p')).toEqual([
      '1 Sep 2026 to 30 Sep 2026, 30 days',
      '₱1,000,000.00 budget, Footings',
    ]);
  });

  it('leads the summary with what is behind, then the plan, from the server figures', async () => {
    const { root } = await open();

    expect(texts(root, '.facts__item')).toEqual([
      '1 of 3 activities is behind',
      '₱1,300,000.00 of work planned by today, of ₱2,200,000.00 budgeted',
      "1 budget line (₱200,000.00) is not in any activity, so it is planned evenly over the project's dates.",
    ]);
  });

  it('draws plan, work done and spending with a sentence, and the same figures as a table', async () => {
    const { fixture, root } = await open();

    const chart = root.querySelector('app-s-curve-chart [role="img"]')!;
    expect(chart.getAttribute('aria-label')).toContain('By today (2 Nov 2026)');
    expect(root.querySelectorAll('polyline')).toHaveLength(3);
    // The amounts of one date, today's to begin with, stand beside the lines.
    expect(text(root, '.reader b')).toBe('2 Nov 2026 (today)');
    expect(texts(root, 'app-s-curve-chart .legend dd')).toEqual([
      '₱1,300,000.00',
      '₱1,240,000.00',
      '₱1,180,000.00',
    ]);

    buttonNamed(root, 'Show as a table').click();
    await settle(fixture);
    expect(root.querySelector('polyline')).toBeNull();
    expect(root.querySelectorAll('app-s-curve-chart tbody tr')).toHaveLength(5);
    expect(text(root, 'app-s-curve-chart tbody tr:nth-child(3) th')).toBe('2 Nov 2026 (today)');
    expect(text(root, 'app-s-curve-chart tbody tr:nth-child(4) td:nth-of-type(2)')).toBe('Not yet');
  });

  it('reads the amounts of another date with the slider, in words for a screen reader too', async () => {
    const { fixture, root } = await open();
    const slider = root.querySelector<HTMLInputElement>('.reader input')!;
    expect(slider.max).toBe('4');

    slider.value = '1';
    slider.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(text(root, '.reader b')).toBe('6 Oct 2026');
    expect(texts(root, 'app-s-curve-chart .legend dd')).toEqual([
      '₱1,085,714.29',
      '₱950,000.00',
      '₱900,000.00',
    ]);
    expect(slider.getAttribute('aria-valuetext')).toContain('6 Oct 2026, Planned ₱1,085,714.29');
  });

  it('flags an activity without budget lines and leaves the S-curve out while nothing has weight', async () => {
    const base = scheduleFixture();
    const { root, api } = await open({
      schedule: {
        ...base,
        usesSchedule: false,
        planWeightMinor: 0,
        activities: [
          {
            ...base.activities[0]!,
            needsLines: true,
            weightMinor: 0,
            percentCompleteBps: null,
            budgetLineIds: [],
          },
        ],
      },
    });

    expect(text(root, '.activity__note')).toBe('Link budget lines to include it in the plan.');
    expect(text(root, '.facts__item')).toContain(
      'Link budget lines to an activity to plan with this schedule.',
    );
    expect(root.querySelector('app-s-curve-chart')).toBeNull();
    expect(api.curve).toHaveBeenCalledTimes(1);
  });

  it('says why the plan is not used when budget lines are outside the activities and the project has no end date', async () => {
    const { root } = await open({
      schedule: scheduleFixture({ usesSchedule: false }),
    });

    const facts = texts(root, '.facts__item').join(' ');
    expect(facts).toContain("the project has no end date, so they can't be planned yet");
    expect(facts).not.toContain('Link budget lines to an activity');
    expect(root.querySelector('app-s-curve-chart')).toBeNull();
  });
});

describe('ScheduleView: before there is a plan', () => {
  it('explains that the budget comes first when the project has no budget lines', async () => {
    const schedule = scheduleFixture({ activities: [], budgetLines: [], usesSchedule: false });
    const { root } = await open({ schedule, permissions: [...PLANNER, Permission.costsWrite] });

    expect(text(root, 'app-empty-state')).toContain('The budget comes before the schedule');
    expect(root.textContent).not.toContain('Add activity');
    expect(buttonNamed(root, 'Go to the budget').getAttribute('href')).toBe(
      `/projects/${PROJECT_ID}/budget`,
    );
    TestBed.resetTestingModule();

    // Someone who cannot change the budget is told who can.
    const planner = await open({ schedule });
    expect(text(planner.root, 'app-empty-state')).toContain('A cost engineer can add them.');
    expect(planner.root.querySelector('app-empty-state a')).toBeNull();
    TestBed.resetTestingModule();

    // Nobody can any more once the project is archived.
    const archived = await open({ schedule, project: projectFixture({ status: 'Archived' }) });
    expect(text(archived.root, 'app-empty-state')).not.toContain('can add them');
  });

  it('invites a planner to add the first activity', async () => {
    const { root } = await open({
      schedule: scheduleFixture({ activities: [], usesSchedule: false }),
    });

    expect(text(root, 'app-empty-state')).toContain('Plan the work over time');
    expect(buttonNamed(root, 'Add activity')).toBeTruthy();
  });

  it('gives a reader the plan without any planning buttons', async () => {
    const { root } = await open({ permissions: READER });

    expect(root.querySelectorAll('.activity__name')).toHaveLength(3);
    expect(root.textContent).not.toContain('Add activity');
    expect(root.textContent).not.toContain('Set baseline');
    expect(root.querySelector('.activity app-menu')).toBeNull();
  });

  it('keeps an archived project read-only and says why', async () => {
    const { root } = await open({ project: projectFixture({ status: 'Archived' }) });

    expect(root.textContent).not.toContain('Add activity');
    expect(root.textContent).toContain(
      "This project is archived, so its schedule can't be changed.",
    );
  });
});

describe('ScheduleView: planning', () => {
  it('asks before setting the baseline, says what it means, and sends the activities on screen', async () => {
    const { fixture, root, api } = await open();

    buttonNamed(root, 'Set baseline').click();
    await settle(fixture);
    expect(text(dialog(), 'h2')).toBe('Set the baseline?');
    expect(text(dialog(), '.confirm-message')).toContain(
      'saves the planned dates of all 3 activities as the baseline',
    );

    buttonNamed(dialog(), 'Set baseline').click();
    await settle(fixture);

    expect(api.setBaseline).toHaveBeenCalledTimes(1);
    expect(api.setBaseline.mock.calls[0]![1]).toHaveLength(3);
    expect(document.querySelector('dialog')).toBeNull();
    expect(text(root, '.panel__foot')).toContain('Baseline set 2 Nov 2026');
    expect(text(root, '.panel__foot')).toContain('Set the baseline again');
  });

  it('shows a schedule that changed meanwhile as a warning with a way to reload', async () => {
    const conflict = new ApiError({
      status: 409,
      title: 'Someone else changed this',
      detail: 'Reload to see the latest version.',
      code: 'concurrency_conflict',
    });
    const { fixture, root, api } = await open({
      api: { setBaseline: stub(() => throwError(() => conflict)) },
    });

    buttonNamed(root, 'Set baseline').click();
    await settle(fixture);
    buttonNamed(dialog(), 'Set baseline').click();
    await settle(fixture);

    expect(text(root, 'app-api-error-alert')).toContain('Reload to see the latest version.');
    buttonNamed(root, 'Reload schedule').click();
    await settle(fixture);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('adds an activity with the lines picked, offering only lines no other activity holds', async () => {
    const { fixture, root, api } = await open();

    buttonNamed(root, 'Add activity').click();
    await settle(fixture);
    const form = dialog();
    expect(texts(form, '.choice__label')).toEqual(['Site office']);
    expect(form.textContent).toContain('3 lines are already in other activities and not listed.');

    type(form, 'input[formcontrolname="name"]', 'Site office set-up');
    type(form, 'input[formcontrolname="plannedStart"]', '2026-11-03');
    type(form, 'input[formcontrolname="plannedFinish"]', '2026-11-10');
    form.querySelector<HTMLInputElement>('.choice input')!.click();
    await settle(fixture);
    buttonNamed(form, 'Add activity').click();
    await settle(fixture);

    expect(api.create).toHaveBeenCalledTimes(1);
    const [, details, requestId] = api.create.mock.calls[0]!;
    expect(details).toEqual({
      name: 'Site office set-up',
      plannedStart: '2026-11-03',
      plannedFinish: '2026-11-10',
      budgetLineIds: [OFFICE_LINE],
    });
    expect(typeof requestId).toBe('string');
    expect(document.querySelector('dialog')).toBeNull();
  });

  it("keeps the form open and puts the server's message about a line under the picker", async () => {
    const refusal = new ApiError({
      status: 422,
      title: 'Check the highlighted fields',
      detail: 'Some details need fixing.',
      code: 'validation_failed',
      errors: { 'budgetLineIds[0]': ['"Site office" is already in the activity "Mobilization".'] },
    });
    const { fixture, root, api } = await open({
      api: { create: stub(() => throwError(() => refusal)) },
    });

    buttonNamed(root, 'Add activity').click();
    await settle(fixture);
    const form = dialog();
    type(form, 'input[formcontrolname="name"]', 'Site office set-up');
    type(form, 'input[formcontrolname="plannedFinish"]', '2026-11-30');
    form.querySelector<HTMLInputElement>('.choice input')!.click();
    await settle(fixture);
    buttonNamed(form, 'Add activity').click();
    await settle(fixture);

    expect(api.create).toHaveBeenCalledTimes(1);
    expect(text(form, 'app-field-group .field__error')).toBe(
      '"Site office" is already in the activity "Mobilization".',
    );
    expect(form.querySelector<HTMLInputElement>('input[formcontrolname="name"]')!.value).toBe(
      'Site office set-up',
    );
  });

  it('changes an activity with its version, keeping its own lines ticked', async () => {
    const { fixture, root, api } = await open();

    root.querySelector<HTMLButtonElement>('.activity app-menu button')!.click();
    await settle(fixture);
    buttonNamed(root, 'Change dates or budget lines').click();
    await settle(fixture);
    const form = dialog();
    expect(texts(form, '.choice__label')).toEqual(['Footings', 'Site office']);
    expect(form.querySelector<HTMLInputElement>('.choice input')!.checked).toBe(true);
    buttonNamed(form, 'Save activity').click();
    await settle(fixture);

    expect(api.update).toHaveBeenCalledTimes(1);
    const [, activityId, details] = api.update.mock.calls[0]!;
    expect(activityId).toBe(scheduleFixture().activities[0]!.id);
    expect(details).toMatchObject({
      name: 'Foundations',
      budgetLineIds: [scheduleFixture().budgetLines[0]!.id],
    });
  });

  it('removes an activity only with a reason', async () => {
    const { fixture, root, api } = await open();

    root.querySelector<HTMLButtonElement>('.activity app-menu button')!.click();
    await settle(fixture);
    buttonNamed(root, 'Remove activity').click();
    await settle(fixture);
    const form = dialog();
    expect(text(form, 'h2')).toBe('Remove this activity?');

    type(form, 'textarea', 'Merged into Masonry walls');
    buttonNamed(form, 'Remove activity').click();
    await settle(fixture);

    expect(api.remove).toHaveBeenCalledTimes(1);
    expect(api.remove.mock.calls[0]![2]).toBe('Merged into Masonry walls');
  });
});
