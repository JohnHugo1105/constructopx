import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { Icon } from '../../shared/ui/icon/icon';
import { TimeClockApi } from './timeclock-api';

/**
 * On a project's Crew page: when days of time clock scans wait for review, one row says so and leads to them. It shows nothing when nothing waits,
 * and nothing to people who don't confirm scans (it isn't even asked for).
 */
@Component({
  selector: 'app-team-time-clock-notice',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (waiting()) {
      <div class="panel">
        <a class="list-row" [routerLink]="['/time-clock', projectId()]">
          <span class="list-row__icon"><app-icon name="clock" [size]="20" /></span>
          <span class="list-row__text">
            <span class="list-row__title">Time clock scans to review</span>
            <span class="list-row__sub">{{ about() }}</span>
          </span>
          <span class="list-row__act">Review</span>
        </a>
      </div>
    }
  `,
})
export class TeamTimeClockNotice {
  readonly projectId = input.required<string>();

  private readonly api = inject(TimeClockApi);
  private readonly session = inject(SessionState);

  private readonly summary = rxResource({
    params: () => ({
      projectId: this.projectId(),
      allowed: this.session.can(Permission.timeClockReview),
    }),
    stream: ({ params }) => (params.allowed ? this.api.summary(params.projectId) : of(null)),
  });

  protected readonly waiting = computed(() => {
    const summary = this.summary.hasValue() ? this.summary.value() : null;
    return summary && summary.rowsWaiting > 0 ? summary : null;
  });

  /** "2 days, from 31 Oct 2026". */
  protected readonly about = computed(() => {
    const summary = this.waiting();
    if (!summary) return '';
    const days = summary.daysWaiting === 1 ? '1 day' : `${summary.daysWaiting} days`;
    return `${days}, from ${formatDate(summary.earliestDate)}`;
  });
}
