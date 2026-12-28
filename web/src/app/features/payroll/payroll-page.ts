import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatMoney } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { PayrollListState } from './payroll-list-state';
import { PAYROLL_STATUS } from './payroll-rules';
import { runLabel } from './premium-rules';

/**
 * The payroll runs, newest first, one row each, paged by the server: the period (or the year of a 13th-month payroll), its state and the
 * API's totals. Only people who prepare payroll are offered "New payroll run", the primary action, and "13th-month pay" beside it once there
 * are payrolls to work it out from. What decides the pay (the rules, the holidays and the contribution tables) is in a panel beside the list,
 * under it on a phone.
 */
@Component({
  selector: 'app-payroll-page',
  imports: [
    RouterLink,
    PageHeader,
    Button,
    Icon,
    StatusChip,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
  ],
  providers: [PayrollListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './payroll-page.html',
  styleUrl: './payroll-page.scss',
})
export class PayrollPage {
  protected readonly state = inject(PayrollListState);
  private readonly session = inject(SessionState);

  protected readonly canRun = this.session.permit(Permission.payrollRun);

  protected readonly rules = [
    {
      name: 'Pay rules',
      about: 'What overtime, nights, rest days and holidays pay',
      link: '/payroll/rules',
    },
    { name: 'Holidays', about: 'The days that are paid as holidays', link: '/payroll/holidays' },
    {
      name: 'Contribution and tax tables',
      about: 'SSS, PhilHealth, Pag-IBIG and withholding tax',
      link: '/payroll/statutory',
    },
  ];

  /** No runs yet: the empty state carries the one next step, so the toolbar button would only repeat it. */
  protected readonly empty = computed(
    () => !this.state.loadingFirst() && !this.state.error() && this.state.items().length === 0,
  );

  protected readonly rows = computed(() => {
    const currency = this.session.currencyCode();
    return this.state.items().map((run) => ({
      id: run.id,
      period: runLabel(run),
      status: PAYROLL_STATUS[run.status],
      voided: run.status === 'Voided',
      about: [
        run.workerCount === 1 ? '1 worker' : `${run.workerCount} workers`,
        `gross pay ${formatMoney(run.totalGrossMinor, currency)}`,
        ...(run.totalDeductionsMinor > 0
          ? [`deductions ${formatMoney(run.totalDeductionsMinor, currency)}`]
          : []),
      ].join(', '),
      net: formatMoney(run.totalNetMinor, currency),
    }));
  });
}
