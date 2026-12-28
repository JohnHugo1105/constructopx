import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatMoney } from '../../shared/presentation/money';
import { RetryLine } from '../../shared/ui/retry-line/retry-line';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { PayrollApi } from './payroll-api';
import { periodLabel } from './payroll-rules';

const STATE_WORDS = {
  Draft: 'Prepared, not approved yet',
  Approved: 'Approved',
  Voided: 'Voided',
} as const;

/** The latest payroll: its dates, where it stands and what goes out. */
@Component({
  selector: 'app-pay-digest',
  imports: [RouterLink, RetryLine, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="pay-digest-title">
      <div class="panel__head">
        <h2 class="panel__title" id="pay-digest-title">Latest payroll</h2>
        <a class="text-link" routerLink="/payroll">All payrolls</a>
      </div>
      @if (runs.isLoading()) {
        <div class="panel__body">
          <app-skeleton [lines]="3" label="Loading the latest payroll" />
        </div>
      } @else if (runs.error()) {
        <div class="panel__body"><app-retry-line (retry)="runs.reload()" /></div>
      } @else {
        <ul class="digest">
          @if (run(); as latest) {
            <li>
              <span class="text-muted">{{ latest.period }}</span>
              <b>{{ latest.state }}</b>
              <a class="text-link" [routerLink]="['/payroll', latest.id]">Open this payroll</a>
            </li>
            @if (!latest.voided) {
              <li>
                <span class="text-muted">{{ latest.workers }}</span>
                <b class="money">{{ latest.net }}</b>
              </li>
            } @else if (canRun()) {
              <li>
                <span class="text-muted">Its hours can be paid again.</span>
                <a class="text-link" routerLink="/payroll/new">Prepare a payroll</a>
              </li>
            }
          } @else {
            <li>
              <b>No payroll yet</b>
              <span class="text-muted"
                >It is worked out from the hours recorded for a pay period.</span
              >
              @if (canRun()) {
                <a class="text-link" routerLink="/payroll/new">Prepare a payroll</a>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class PayDigest {
  private readonly session = inject(SessionState);
  private readonly api = inject(PayrollApi);

  protected readonly canRun = this.session.permit(Permission.payrollRun);
  protected readonly runs = rxResource({ stream: () => this.api.list({ page: 1, pageSize: 1 }) });

  protected readonly run = computed(() => {
    const latest = this.runs.hasValue() ? this.runs.value().items[0] : undefined;
    if (!latest) return null;
    return {
      id: latest.id,
      period: periodLabel(latest.periodStart, latest.periodEnd),
      state: STATE_WORDS[latest.status],
      voided: latest.status === 'Voided',
      workers:
        latest.workerCount === 1 ? '1 worker receives' : `${latest.workerCount} workers receive`,
      net: formatMoney(latest.totalNetMinor, this.session.currencyCode()),
    };
  });
}
