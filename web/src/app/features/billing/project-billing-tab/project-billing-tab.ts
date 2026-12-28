import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { asApiError } from '../../../core/api/api-error';
import { DEFAULT_PAGE_SIZE } from '../../../core/api/paged-result';
import { ToastService } from '../../../core/notifications/toast-service';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { injectListQuery } from '../../../shared/list-query/list-query';
import { formatDate } from '../../../shared/presentation/business-time';
import { formatMoney } from '../../../shared/presentation/money';
import { formatBps } from '../../../shared/presentation/percent';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { Pager } from '../../../shared/ui/pager/pager';
import { Ruler } from '../../../shared/ui/ruler/ruler';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { ProjectBondsCard } from '../../bonds/project-bonds-card/project-bonds-card';
import { latestValue } from '../../costing/resource-helpers';
import { contractPriceOf } from '../../projects/contract-price';
import { ProjectContext } from '../../projects/project-context';
import { BillFormDialog, BillFormContext } from '../bill-form-dialog';
import { BillingApi } from '../billing-api';
import { BILL_KIND, billName, billStatus } from '../billing-rules';
import { Bill, BillKind, BillingTerms, ProjectBilling } from '../billing.models';
import { contractRuler, owedSentence } from '../receivables-ruler';
import { TermsDialog } from '../terms-dialog';

/**
 * "10% retention, 2% withholding, payment due in 30 days": the terms in one line. A down payment, VAT withheld and a government
 * client are named only when they apply.
 */
export function termsSummary(terms: BillingTerms): string {
  const retention =
    terms.retentionBps === 0 ? 'no retention' : `${formatBps(terms.retentionBps)} retention`;
  const withholding =
    terms.creditableWithholdingBps === 0
      ? 'no withholding'
      : `${formatBps(terms.creditableWithholdingBps)} withholding`;
  const due =
    terms.paymentTermsDays === 0
      ? 'payment due on billing'
      : `payment due in ${terms.paymentTermsDays} day${terms.paymentTermsDays === 1 ? '' : 's'}`;
  const parts = [retention, withholding];
  if (terms.vatWithholdingBps > 0) parts.push(`${formatBps(terms.vatWithholdingBps)} VAT withheld`);
  if (terms.advanceBps > 0) parts.push(`${formatBps(terms.advanceBps)} down payment`);
  parts.push(due);
  if (terms.isGovernmentClient) parts.push('government client');
  return parts.join(', ');
}

/** What the folded terms explain, one line per term that applies. */
export function termsNotes(terms: BillingTerms): string[] {
  const notes = [
    'Each progress bill holds back the retention until the project is completed. Withholding tax is taken from the amount before VAT, and the client gives a certificate for it.',
  ];
  if (terms.vatWithholdingBps > 0)
    notes.push(
      'The VAT the client withholds is also taken from the amount before VAT, with its own certificate.',
    );
  if (terms.advanceBps > 0)
    notes.push(
      'The down payment is billed before the first progress bill. Each progress bill then recovers it in proportion to the work billed, so it is all recovered when the work reaches the contract price.',
    );
  if (terms.isGovernmentClient)
    notes.push(
      'A government client allows a down payment of up to 15%, and added work over 10% of the original contract price is flagged on the change order.',
    );
  return notes;
}

/**
 * A project's bills to its client: what is still to collect, laid against the contract price (received, late, due, kept back, not billed
 * yet), the bills with their state, and the one next step ("Bill the down payment" while the terms take one and none exists, otherwise
 * "New bill" for people who prepare bills). The exact figures and the terms are folded until needed. An archived project is read-only and
 * says so in one line. Every figure is the server's.
 */
@Component({
  selector: 'app-project-billing-tab',
  imports: [
    RouterLink,
    ApiErrorAlert,
    Button,
    EmptyState,
    Icon,
    Pager,
    Ruler,
    Skeleton,
    StatusChip,
    BillFormDialog,
    ProjectBondsCard,
    TermsDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-billing-tab.html',
  styleUrl: './project-billing-tab.scss',
})
export class ProjectBillingTab {
  private readonly context = inject(ProjectContext);
  private readonly api = inject(BillingApi);
  private readonly session = inject(SessionState);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  /** The page of bills lives in the address (`?page=2`), like every other list. */
  protected readonly query = injectListQuery({});
  protected readonly page = computed(() => this.query.values().page);

  private readonly resource = rxResource({
    params: () => {
      const projectId = this.context.projectId();
      return projectId ? { projectId, page: this.page() } : undefined;
    },
    stream: ({ params }) => this.api.projectBilling(params.projectId, params.page, DEFAULT_PAGE_SIZE),
  });
  protected readonly billing = latestValue<ProjectBilling>(this.resource);
  protected readonly loading = computed(
    () => this.resource.isLoading() && this.billing() === undefined,
  );
  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly newBill = signal<BillKind | null>(null);
  protected readonly editingTerms = signal(false);

  protected readonly isArchived = this.context.isArchived;
  protected readonly projectId = this.context.projectId;
  private readonly canManage = computed(
    () => this.session.can(Permission.billingManage) && !this.isArchived(),
  );
  /** The price is one of the project's own details, so the people who may change those add it. */
  protected readonly canAddPrice = this.context.canManage;

  protected readonly view = computed(() => {
    const billing = this.billing();
    if (!billing) return null;
    const currency = this.session.currencyCode();
    const money = (minor: number): string => formatMoney(minor, currency);
    const price = contractPriceOf(billing.contractPriceMinor);
    const hasPrice = price !== null;
    const hasBills = billing.bills.total > 0;
    return {
      hasPrice,
      hasBills,
      title: billing.billedToDateMinor + billing.advanceBilledMinor === 0 ? 'Nothing is billed yet' : owedSentence(billing, currency),
      percentBilled:
        billing.percentBilledBps === null || price === null
          ? ''
          : `${formatBps(billing.percentBilledBps)} of the ${money(price)} contract price is billed`,
      ruler: billing.billedToDateMinor + billing.advanceBilledMinor > 0 ? contractRuler(billing, currency) : null,
      // A down payment is received and its work is still not billed, so the bar holds it twice over: say once what it is.
      downPayment:
        billing.advanceToRecoverMinor > 0
          ? `${money(billing.advanceToRecoverMinor)} of this is a down payment. It is taken off later bills as the work is done.`
          : '',
      amounts: this.amounts(billing, money),
      // The down payment leads only while one can be billed: the terms take one and none exists yet.
      canBillAdvance: this.canManage() && billing.advanceToBillMinor !== null,
      advanceMessage:
        billing.advanceToBillMinor === null
          ? ''
          : `The billing terms take a down payment of ${money(billing.advanceToBillMinor)}, ${formatBps(billing.terms.advanceBps)} of the contract price. Bill it before the first progress bill; each progress bill then recovers its share.`,
      terms: termsSummary(billing.terms),
      termsNotes: termsNotes(billing.terms),
      termsDefault: billing.terms.isDefault,
      canBill: this.canManage() && hasPrice && (billing.remainingToBillMinor ?? 0) > 0,
      canRelease: this.canManage() && billing.canReleaseRetention,
      canEditTerms: this.canManage(),
      fullyBilled: hasPrice && billing.remainingToBillMinor === 0,
      rows: billing.bills.items.map((bill) => ({
        id: bill.id,
        what: bill.description || billName(bill),
        about: [
          bill.description ? billName(bill) : '',
          // A progress bill is the usual one; only the others say what they are.
          bill.kind === 'Progress' ? '' : BILL_KIND[bill.kind],
          formatDate(bill.billingDate),
          `due ${formatDate(bill.dueDate)}`,
        ]
          .filter(Boolean)
          .join(', '),
        status: billStatus(bill),
        voided: bill.status === 'Void',
        amount: money(bill.grossMinor),
        toCollect:
          bill.status === 'Issued' && bill.outstandingMinor > 0
            ? `${money(bill.outstandingMinor)} to collect`
            : '',
      })),
      total: billing.bills.total,
      pageSize: billing.bills.pageSize,
    };
  });

  protected readonly formContext = computed<BillFormContext | null>(() => {
    const billing = this.billing();
    if (!billing) return null;
    return {
      projectId: billing.projectId,
      contractPriceMinor: billing.contractPriceMinor,
      billedToDateMinor: billing.billedToDateMinor,
      retentionHeldMinor: billing.retentionHeldMinor,
      advanceBps: billing.terms.advanceBps,
      advanceToBillMinor: billing.advanceToBillMinor,
    };
  });

  /** The exact figures behind the bar, for the person who checks them against the books. */
  private amounts(
    billing: ProjectBilling,
    money: (minor: number) => string,
  ): readonly { readonly label: string; readonly text: string }[] {
    const lines: (readonly [string, number | null | undefined])[] = [
      ['Contract price', billing.contractPriceMinor],
      ['Billed to date', billing.billedToDateMinor],
      ['Collected', billing.collectedMinor],
      ['Still to collect', billing.outstandingMinor],
      [`Late, on ${billing.overdueCount} bill${billing.overdueCount === 1 ? '' : 's'}`, billing.overdueMinor || null],
      ['Retention held', billing.retentionWithheldMinor > 0 ? billing.retentionHeldMinor : null],
      ['Tax withheld by the client', billing.taxWithheldMinor || null],
      ['Down payment billed', billing.advanceBilledMinor || null],
      ['Down payment still to recover', billing.advanceBilledMinor > 0 ? billing.advanceToRecoverMinor : null],
      ['Not billed yet', billing.remainingToBillMinor],
    ];
    return lines.flatMap(([label, minor]) =>
      minor === null || minor === undefined ? [] : [{ label, text: money(minor) }],
    );
  }

  protected reload(): void {
    this.resource.reload();
  }

  protected goTo(page: number): void {
    this.query.setPage(page);
  }

  protected async billSaved(bill: Bill): Promise<void> {
    this.newBill.set(null);
    this.toast.success('Draft bill saved.');
    await this.router.navigate(['/billing/bills', bill.id]);
  }

  protected termsSaved(): void {
    this.editingTerms.set(false);
    this.toast.success('Billing terms saved.');
    this.reload();
  }
}
