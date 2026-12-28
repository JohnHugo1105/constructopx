import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDateTime } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { Alert } from '../../shared/ui/alert/alert';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { Icon } from '../../shared/ui/icon/icon';
import { MoreMenu } from '../../shared/ui/menu/more-menu';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Step, Steps } from '../../shared/ui/steps/steps';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { hoursWords } from '../workforce/attendance-sheet';
import { ApproveRunDialog } from './approve-run-dialog';
import { DeductionsDialog } from './deductions-dialog';
import { payrollExportUrl } from './payroll-api';
import { PAYROLL_STATUS, runActions } from './payroll-rules';
import {
  archivedPostingsNote,
  holidayNote,
  payBreakdown,
  runTitle,
  thirteenthMonthDifferenceNote,
} from './premium-rules';
import { PayrollRunState } from './payroll-run-state';
import { LineView, PayrollLineDetail } from './payroll-line-detail';
import { PayrollDeduction, PayrollLine, PayrollRun } from './payroll.models';
import { RecalculateStatutoryDialog } from './recalculate-statutory-dialog';
import { StatutoryApi } from './statutory-api';
import { deductionSource, needsSetupLines } from './statutory-rules';
import { PayrollStatutory, StatutoryStatus } from './statutory.models';
import { VoidRunDialog } from './void-run-dialog';
import { AdjustStatutoryDialog } from './adjust-statutory-dialog';
import { firstValueFrom } from 'rxjs';

/**
 * One payroll run: where a draft is on its way to the pay, what the workers receive and the one next step for this person; then a line for
 * each worker that opens to show how the pay was made up, what was deducted and which projects it is charged to. On a phone the step stays in
 * reach at the bottom of the screen. What a person can do follows what they hold and what state the run is in: prepare people enter
 * deductions and void a draft, approvers approve and void an approved payroll, and a person who may only read sees the figures and no
 * buttons. Every figure shown comes from the API.
 */
@Component({
  selector: 'app-payroll-run-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    Alert,
    ApiErrorAlert,
    Button,
    Icon,
    MoreMenu,
    Skeleton,
    StatusChip,
    Steps,
    ApproveRunDialog,
    DeductionsDialog,
    PayrollLineDetail,
    VoidRunDialog,
    AdjustStatutoryDialog,
    RecalculateStatutoryDialog,
  ],
  providers: [PayrollRunState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './payroll-run-page.html',
  styleUrl: './payroll-run-page.scss',
})
export class PayrollRunPage {
  /** Bound from the route (`/payroll/:id`). */
  readonly id = input.required<string>();

  protected readonly state = inject(PayrollRunState);
  protected readonly viewport = inject(Viewport);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);

  protected readonly approving = signal(false);
  protected readonly voiding = signal(false);
  protected readonly editing = signal<PayrollLine | null>(null);
  protected readonly adjusting = signal<{ line: PayrollLine; deduction: PayrollDeduction } | null>(
    null,
  );
  protected readonly recalculating = signal(false);
  private readonly statutoryApi = inject(StatutoryApi);
  protected readonly statutory = signal<PayrollStatutory | null>(null);
  protected readonly statutoryStatus = signal<StatutoryStatus | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly title = computed(() =>
    this.state.status() === 'ready' ? runTitle(this.state.run()) : 'Payroll run',
  );

  protected readonly thirteenthMonth = computed(
    () => this.state.status() === 'ready' && this.state.run().kind === 'ThirteenthMonth',
  );

  /**
   * Quiet lines under the workers: no holiday is entered for the payroll's year, or the server left workers posted to archived projects out
   * of holiday pay (the API decides both).
   */
  protected readonly notes = computed(() =>
    this.state.status() === 'ready'
      ? [holidayNote(this.state.run()), archivedPostingsNote(this.state.run())].filter(
          (note) => note !== null,
        )
      : [],
  );

  /** On an approved payroll: workers whose 13th-month pay was paid before it and who are owed the difference. */
  protected readonly differenceNote = computed(() =>
    this.state.status() === 'ready' ? thirteenthMonthDifferenceNote(this.state.run()) : null,
  );

  protected readonly actions = computed(() =>
    runActions(this.state.run().status, {
      canRun: this.session.can(Permission.payrollRun),
      canApprove: this.session.can(Permission.payrollApprove),
    }),
  );
  protected readonly canRun = this.session.permit(Permission.payrollRun);
  protected readonly canSetUp = this.session.permit(Permission.statutoryManage);
  protected readonly hasSteps = computed(() => {
    const can = this.actions();
    return can.approve || can.exportRegister || can.void || this.canRun();
  });

  /** A draft's way from the hours to the pay. Once approved there is no bar: whether the pay went out is not known here. */
  protected readonly steps = computed<readonly Step[] | null>(() => {
    if (this.state.status() !== 'ready' || this.state.run().status !== 'Draft') return null;
    const run = this.state.run();
    const hands: readonly Step[] = [
      { name: run.createdByName ? `Prepared by ${run.createdByName}` : 'Prepared', state: 'done' },
      { name: this.actions().approve ? 'Approve it' : 'An accountant approves it', state: 'now' },
      { name: 'Pay the workers', state: 'later' },
    ];
    // 13th-month pay comes from the year's payrolls, not from hours, and carries no contributions.
    return run.kind === 'ThirteenthMonth'
      ? hands
      : [
          { name: 'Hours recorded', state: 'done' },
          ...hands,
          { name: 'Remit the contributions', state: 'later' },
        ];
  });

  protected readonly summary = computed(() => {
    if (this.state.status() !== 'ready') return null;
    const run = this.state.run();
    const zone = this.session.timeZoneId();
    const currency = this.session.currencyCode();
    const history: string[] = [];
    if (run.createdByName)
      history.push(`Prepared by ${run.createdByName} on ${formatDateTime(run.createdAtUtc, zone)}`);
    if (run.approvedAtUtc)
      history.push(
        `Approved${run.approvedByName ? ` by ${run.approvedByName}` : ''} on ${formatDateTime(run.approvedAtUtc, zone)}`,
      );
    if (run.voidedAtUtc)
      history.push(
        `Voided${run.voidedByName ? ` by ${run.voidedByName}` : ''} on ${formatDateTime(run.voidedAtUtc, zone)}`,
      );
    return {
      status: PAYROLL_STATUS[run.status],
      workers: run.workerCount === 1 ? '1 worker' : `${run.workerCount} workers`,
      history,
      meaning: this.meaning(run),
      voidReason: run.voidReason,
      gross: formatMoney(run.totalGrossMinor, currency),
      deductions: formatMoney(-run.totalDeductionsMinor, currency),
      net: formatMoney(run.totalNetMinor, currency),
      draft: run.status === 'Draft',
      // Nothing is remitted for a voided payroll, so its page must not say "to remit".
      voided: run.status === 'Voided',
      exportUrl: payrollExportUrl(run.id),
    };
  });

  /** The lines with their figures and words worked out, so the template only prints them. */
  protected readonly lines = computed<readonly LineView[]>(() => {
    if (this.state.status() !== 'ready') return [];
    const currency = this.session.currencyCode();
    const money = (minor: number): string => formatMoney(minor, currency);
    return this.state.run().lines.map((line) => ({
      line,
      id: line.workerId,
      name: line.workerName,
      sub: `${line.employeeNumber}, ${line.designation}`,
      hours:
        (line.thirteenthMonthPayMinor ?? 0) > 0
          ? `Basic pay ${money(line.thirteenthMonthBasisMinor ?? 0)}`
          : hoursWords(line.regularHours, line.overtimeHours),
      gross: money(line.grossPayMinor),
      deductions: money(line.deductionsMinor),
      taken: money(-line.deductionsMinor),
      net: money(line.netPayMinor),
      breakdown: payBreakdown(line, money),
      deductionRows: line.deductions.map((item) => ({
        id: item.id,
        description: item.description,
        amount: money(item.amountMinor),
        source: deductionSource(item),
        reason: item.isAdjusted ? item.adjustmentReason : null,
        deduction: item,
      })),
      employerShares: line.employerSharesMinor > 0 ? money(line.employerSharesMinor) : null,
      limited: line.statutoryLimited,
      shares: line.allocations.map((share, index) => ({
        key: `${share.projectId}|${share.subProjectId ?? ''}|${index}`,
        place: share.subProjectName
          ? `${share.projectName}, ${share.subProjectName}`
          : share.projectName,
        hours: hoursWords(share.regularHours, share.overtimeHours),
        amount: money(share.grossMinor),
      })),
    }));
  });

  /** The calculated contributions owed for this run, per agency, from the API (null until loaded, or when there are none). */
  protected readonly remit = computed(() => {
    const data = this.statutory();
    if (!data || data.agencies.length === 0) return null;
    const currency = this.session.currencyCode();
    const money = (minor: number): string => formatMoney(minor, currency);
    return {
      total: money(data.totalToRemitMinor),
      agencies: data.agencies.map((agency) => ({
        key: agency.agency,
        label: agency.label,
        from:
          `${money(agency.employeeMinor)} from the pay of ${agency.workerCount === 1 ? '1 worker' : `${agency.workerCount} workers`}` +
          (agency.agency === 'WithholdingTax'
            ? ''
            : `, ${money(agency.employerMinor)} from the company`),
        toRemit: money(agency.toRemitMinor),
      })),
    };
  });

  /** One quiet line per agency that is not worked out yet; only on a draft, where it can still be entered. */
  protected readonly setupLines = computed(() =>
    this.state.status() === 'ready' &&
    this.state.run().status === 'Draft' &&
    !this.thirteenthMonth()
      ? needsSetupLines(this.statutoryStatus())
      : [],
  );

  /** What the state means for the person looking: what approving does, who has to act, or that the figures are final. */
  private meaning(run: PayrollRun): string {
    if (run.status === 'Approved')
      return 'The hours and amounts are final. Release the pay from your bank.';
    if (run.status === 'Voided')
      return run.kind === 'ThirteenthMonth'
        ? 'It was voided. Its workers can be included in a new 13th-month payroll.'
        : 'It was voided. Its attendance is free to be paid in a new payroll.';
    if (run.status !== 'Draft') return '';
    if (this.actions().approve)
      return 'Approving makes the hours and amounts final and adds the cost to the projects. No money moves from here: you release the pay from your bank.';
    return this.canRun()
      ? 'Enter deductions and check the figures. Once they look right, ask an accountant to approve this payroll.'
      : 'This payroll is waiting for an accountant to approve it.';
  }

  /** A draft is worked out again from the current pay rules, holidays and tables by whoever prepares payroll. */
  protected readonly canRecalculate = computed(() => this.actions().editDeductions);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.state.load(id));
    });
    // Each time the run changes (loaded, or an action answered), read what it owes the agencies; the status only once.
    effect(() => {
      if (this.state.status() !== 'ready') return;
      const run = this.state.run();
      // 13th-month pay carries no contributions or tax, so there is nothing to ask about.
      if (run.kind === 'ThirteenthMonth') return;
      untracked(() => void this.loadStatutory(run));
    });
  }

  private async loadStatutory(run: PayrollRun): Promise<void> {
    try {
      // The two answers do not depend on each other, so they are asked for together: one wait after the run arrives, not two.
      const needsStatus = run.status === 'Draft' && this.statutoryStatus() === null;
      const [status, figures] = await Promise.all([
        needsStatus ? firstValueFrom(this.statutoryApi.status(run.periodEnd)) : null,
        firstValueFrom(this.statutoryApi.runStatutory(run.id)),
      ]);
      if (status) this.statutoryStatus.set(status);
      this.statutory.set(figures);
    } catch {
      // The contributions summary is extra: the run and its deductions are already on screen, so a failure here stays quiet.
      this.statutory.set(null);
    }
  }

  /** The person who prepared the payroll cannot approve it: give them the address to send to someone who can. */
  protected async copyLinkForAccountant(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.toast.success('Link copied. Send it to an accountant to approve this payroll.');
    } catch {
      this.toast.info('Copy the address from your browser and send it to an accountant.');
    }
  }

  protected adjustSaved(run: PayrollRun): void {
    this.adjusting.set(null);
    this.state.replace(run);
    this.toast.success('Amount saved.');
  }

  protected recalculated(run: PayrollRun): void {
    this.recalculating.set(false);
    this.state.replace(run);
    this.toast.success('Payroll recalculated.');
  }

  protected isOpen(workerId: string): boolean {
    return this.expanded().has(workerId);
  }

  protected toggle(workerId: string): void {
    const next = new Set(this.expanded());
    if (next.has(workerId)) next.delete(workerId);
    else next.add(workerId);
    this.expanded.set(next);
  }

  protected approved(run: PayrollRun): void {
    this.approving.set(false);
    this.state.replace(run);
    this.toast.success('Payroll approved.');
  }

  protected voided(run: PayrollRun): void {
    this.voiding.set(false);
    this.state.replace(run);
    this.toast.success('Payroll voided.');
  }

  protected deductionsSaved(run: PayrollRun): void {
    this.editing.set(null);
    this.state.replace(run);
    this.toast.success('Deductions saved.');
  }

  /** After a refusal the dialogs offer to reload: close whatever is open and fetch the run again. */
  protected reload(): void {
    this.approving.set(false);
    this.voiding.set(false);
    this.editing.set(null);
    this.adjusting.set(null);
    this.recalculating.set(false);
    void this.state.reload();
  }
}
