import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDateWithWeekday, todayIn } from '../../shared/presentation/business-time';
import { RetryLine } from '../../shared/ui/retry-line/retry-line';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { SiteDiaryApi } from './site-diary-api';
import { workersWords } from './site-diary-presentation';

/** What is happening on one site: who is there today and what the last report said. */
@Component({
  selector: 'app-site-digest',
  imports: [RouterLink, RetryLine, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="site-digest-title">
      <div class="panel__head">
        <h2 class="panel__title" id="site-digest-title">On site</h2>
        <a class="text-link" [routerLink]="['/projects', projectId(), 'diary']">Site page</a>
      </div>
      @if (loading()) {
        <div class="panel__body"><app-skeleton [lines]="4" label="Loading the site" /></div>
      } @else {
        <ul class="digest">
          @if (failed()) {
            <li><app-retry-line (retry)="reload()" /></li>
          } @else {
            <li>
              <span class="text-muted">Today’s crew</span>
              <b>{{ crew() }}</b>
              @if (canRecordCrew()) {
                <a class="text-link" [routerLink]="['/projects', projectId(), 'team']"
                  >Record the crew</a
                >
              }
            </li>
            <li>
              <span class="text-muted">Last site report</span>
              @if (report(); as last) {
                <b>{{ last.day }}</b>
                <span>{{ last.line }}</span>
              } @else {
                <b>None yet</b>
              }
            </li>
          }
          <ng-content />
        </ul>
      }
    </section>
  `,
})
export class SiteDigest {
  readonly projectId = input.required<string>();

  private readonly api = inject(SiteDiaryApi);
  private readonly session = inject(SessionState);

  protected readonly canRecordCrew = this.session.permit(Permission.attendanceWrite);

  private readonly today = rxResource({
    params: () => this.projectId(),
    stream: ({ params }) => this.api.filledIn(params, todayIn(this.session.timeZoneId())),
  });
  private readonly reports = rxResource({
    params: () => this.projectId(),
    stream: ({ params }) => this.api.list(params, 1, 1),
  });

  protected readonly loading = computed(() => this.today.isLoading() || this.reports.isLoading());
  protected readonly failed = computed(() => !!this.today.error() || !!this.reports.error());
  protected readonly crew = computed(() => {
    const count = this.today.hasValue() ? this.today.value().onSite.count : 0;
    return count > 0 ? workersWords(count) : 'Not recorded yet';
  });
  protected readonly report = computed(() => {
    const last = this.reports.hasValue() ? this.reports.value().items[0] : undefined;
    return last
      ? { day: formatDateWithWeekday(last.reportDate), line: last.workDoneFirstLine }
      : null;
  });

  protected reload(): void {
    this.today.reload();
    this.reports.reload();
  }
}
