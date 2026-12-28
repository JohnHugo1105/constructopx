import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDateWithWeekday } from '../../shared/presentation/business-time';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { NeedsActionGroup } from '../needs-action/needs-action.models';
import { WorkforceApi } from '../workforce/workforce-api';
import { dayChart } from './day-scale';
import { DayTrack } from './day-track';
import { TimeClockApi } from './timeclock-api';
import { hoursText, scanLine, workers } from './timeclock-presentation';
import { TimeClockDayList, TimeClockDayRow, TimeClockException } from './timeclock.models';

/** How many people's hours fit the panel; the review page has everyone. */
const ROWS_SHOWN = 6;

const EXCEPTION_WORDS: Readonly<Record<TimeClockException, string>> = {
  MissingTimeOut: 'has no time out',
  MissingTimeIn: 'has no time in',
  NotPostedHere: 'was not posted to this project',
  TooLong: 'has more than 16 hours in one day',
};

/**
 * The hours that still have to be confirmed or recorded: the lead of an HR officer's day. It starts from the waiting list the page has
 * already read, and asks only for the day of scans it draws. When nothing waits it asks whether anyone works here at all.
 */
@Component({
  selector: 'app-hours-lead',
  imports: [RouterLink, DayTrack, LeadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <app-lead-panel title="Hours to record" [loading]="true" />
    } @else if (view(); as lead) {
      <app-lead-panel [title]="lead.title" [strip]="lead.strip">
        <p leadText>{{ lead.text }}</p>
        @if (lead.chart; as chart) {
          <div class="day">
            @for (item of chart.bars; track item.row.workerId) {
              <div class="row">
                <span class="name">{{ item.row.workerName }}</span>
                <div>
                  <app-day-track [bar]="item.bar" />
                  <span class="visually-hidden">{{ times(item.row) }}</span>
                </div>
                <span class="hours">{{ hours(item.row) }}</span>
              </div>
            }
            <div class="row" aria-hidden="true">
              <span></span>
              <app-day-track [labels]="chart.labels" />
              <span></span>
            </div>
          </div>
        }
        @if (lead.link; as link) {
          <a leadActions class="btn btn--on-panel" [routerLink]="link">{{ lead.act }}</a>
        }
      </app-lead-panel>
    }
  `,
  styleUrl: './hours-lead.scss',
})
export class HoursLead {
  private readonly api = inject(TimeClockApi);
  private readonly workforce = inject(WorkforceApi);
  private readonly session = inject(SessionState);

  /** What waits on the person, as the page read it; null while it loads. */
  readonly groups = input.required<readonly NeedsActionGroup[] | null>();

  private readonly projectId = computed(() => this.rowsOf('time-clock-to-review')[0]?.id);
  private readonly day = rxResource({
    params: () => this.projectId(),
    stream: ({ params }) => this.api.days(params, null),
  });

  /** No hours wait: all of them are in, or nobody works here yet. */
  private readonly quiet = computed(
    () =>
      this.groups() !== null &&
      this.rowsOf('time-clock-to-review').length === 0 &&
      this.rowsOf('attendance-not-recorded').length === 0,
  );
  private readonly crew = rxResource({
    params: () => (this.quiet() && this.session.can(Permission.workforceRead) ? true : undefined),
    stream: () =>
      this.workforce.list({ search: '', status: '', projectId: '', page: 1, pageSize: 1 }),
  });

  protected readonly loading = computed(
    () => this.groups() === null || this.day.isLoading() || this.crew.isLoading(),
  );

  protected readonly view = computed(() => {
    const scans = this.day.hasValue() ? this.scans(this.day.value()) : null;
    if (scans) return scans;

    // The day could not be read, but the waiting list says it is there: the panel still leads to it, without the bars.
    const [waiting] = this.rowsOf('time-clock-to-review');
    if (waiting)
      return {
        strip: [waiting.label],
        title: 'Time clock hours are waiting to be confirmed',
        text: 'Payroll pays only the hours that are confirmed.',
        chart: null,
        act: 'Review these hours',
        link: ['/time-clock', waiting.id],
      };

    const missing = this.rowsOf('attendance-not-recorded');
    if (missing.length > 0)
      return {
        strip: [missing.length === 1 ? missing[0]!.label : `${missing.length} projects`],
        title: 'Yesterday’s hours are not recorded',
        text: 'Payroll pays only the hours that are recorded.',
        chart: null,
        act: 'Record hours',
        link: ['/projects', missing[0]!.id, 'team'],
      };
    if (this.crew.hasValue() && this.crew.value().total === 0) {
      const canHire = this.session.can(Permission.workforceManage);
      return {
        strip: ['Hours worked'],
        title: 'No workers yet',
        text: 'Hire the first one and post them to a project. The hours that need you then show here every morning.',
        chart: null,
        act: canHire ? 'Hire a worker' : '',
        link: canHire ? ['/workers', 'new'] : null,
      };
    }
    return {
      strip: ['Hours worked'],
      title: 'Hours are recorded up to yesterday',
      text: 'Record today’s crew when they start or finish work.',
      chart: null,
      act: '',
      link: null,
    };
  });

  private rowsOf(key: NeedsActionGroup['key']) {
    return this.groups()?.find((group) => group.key === key)?.rows ?? [];
  }

  /** The day that has waited longest, or null when somebody recorded it since the waiting list was read. */
  private scans(day: TimeClockDayList) {
    const waiting = day.items.filter((row) => !row.alreadyRecorded);
    if (waiting.length === 0) return null;
    // The ones to look at come first, so a big crew never hides them.
    const odd = waiting.filter((row) => row.exceptions.length > 0);
    const clean = waiting.filter((row) => row.exceptions.length === 0);
    const shown = [...odd, ...clean].slice(0, ROWS_SHOWN);
    // A crew of more than one page is read a page at a time, by name: nothing is said here about the hours on its other pages.
    const whole = day.items.length >= day.total;
    const count = whole ? waiting.length : day.total;
    const others = count - odd.length;
    const more = count - shown.length;
    const [first] = odd;
    return {
      strip: [
        day.projectName,
        formatDateWithWeekday(day.workDate),
        ...(day.summary.daysWaiting > 1 ? [`${day.summary.daysWaiting} days waiting`] : []),
      ],
      title:
        first && odd.length === 1
          ? `${first.workerName} ${EXCEPTION_WORDS[first.exceptions[0]!]}`
          : odd.length > 1
            ? `${whole ? '' : 'At least '}${odd.length} of ${workers(count)} need a closer look`
            : `Hours of ${workers(count)} ${whole ? 'are ready to confirm' : 'wait to be confirmed'}`,
      text: [
        !whole
          ? ''
          : odd.length === 0
            ? 'Everyone has a time in and a time out.'
            : others > 0
              ? `The other ${others === 1 ? 'worker’s' : `${others} workers’`} hours are complete.`
              : '',
        more > 0 ? `${more} more on the review page.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      chart: dayChart(shown),
      act: 'Review these hours',
      link: ['/time-clock', day.projectId],
    };
  }

  protected times(row: TimeClockDayRow): string {
    return [scanLine(row), ...row.exceptions.map((exception) => EXCEPTION_WORDS[exception])].join(
      ', ',
    );
  }

  protected hours(row: TimeClockDayRow): string {
    if (row.exceptions.includes('MissingTimeOut')) return 'No time out';
    if (row.exceptions.includes('MissingTimeIn')) return 'No time in';
    return hoursText(row.regularHours + row.proposedOvertimeHours);
  }
}
