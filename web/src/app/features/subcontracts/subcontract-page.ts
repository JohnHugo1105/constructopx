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
import { formatDate, formatDateTime } from '../../shared/presentation/business-time';
import { formatMoney, formatMoneyShort } from '../../shared/presentation/money';
import { formatBps, formatBpsWhole } from '../../shared/presentation/percent';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { MoreMenu } from '../../shared/ui/menu/more-menu';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Ruler, RulerPart } from '../../shared/ui/ruler/ruler';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { ConfirmActionDialog, VariationDialog } from './action-dialogs';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { ClaimDialog } from './claim-dialog';
import { ClaimRow } from './claim-row';
import { PaymentDialog } from './payment-dialog';
import {
  NextStep,
  SUBCONTRACT_STATUS,
  VAT_WORDS,
  methodLabel,
  nextStep,
  subcontractActions,
  waitingLine,
} from './subcontract-presentation';
import { SubcontractState } from './subcontract-state';
import { SubcontractsApi } from './subcontracts-api';
import { Subcontract, SubcontractClaim, SubcontractPayment } from './subcontracts.models';
import { Discussion } from '../collaboration/discussion';

type OpenDialog =
  | { readonly kind: 'award' | 'complete' | 'reopen' | 'cancel' | 'variation' | 'release' }
  | { readonly kind: 'claim'; readonly claim: SubcontractClaim | null }
  | {
      readonly kind: 'certify' | 'discard' | 'void-claim' | 'pay';
      readonly claim: SubcontractClaim;
    }
  | { readonly kind: 'void-payment'; readonly payment: SubcontractPayment };

/**
 * One subcontract, named by its work: how much of it is certified, what is owed and held, and the one next step for this person; then the
 * claims, each with how it adds up, the payments and the variations. On a phone the step stays in reach at the bottom of the screen. What a
 * person can do follows what they hold and the subcontract's state; a person who may only read sees the figures and no buttons. Every
 * figure is the server's.
 */
@Component({
  selector: 'app-subcontract-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    ApiErrorAlert,
    Button,
    Skeleton,
    StatusChip,
    MoreMenu,
    Ruler,
    ClaimRow,
    ConfirmActionDialog,
    ReasonDialog,
    VariationDialog,
    ClaimDialog,
    PaymentDialog,
    Discussion,
  ],
  providers: [SubcontractState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subcontract-page.html',
  styleUrl: './subcontract-page.scss',
})
export class SubcontractPage {
  /** Bound from the route (`/subcontracts/:id`). */
  readonly id = input.required<string>();

  protected readonly state = inject(SubcontractState);
  private readonly api = inject(SubcontractsApi);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);
  protected readonly viewport = inject(Viewport);

  protected readonly open = signal<OpenDialog | null>(null);

  private readonly ready = computed(() =>
    this.state.status() === 'ready' ? this.state.subcontract() : null,
  );

  protected readonly title = computed(() => {
    const value = this.ready();
    return value ? value.title : 'Subcontract';
  });

  protected readonly actions = computed(() => {
    const value = this.ready();
    return value
      ? subcontractActions(value, {
          manage: this.session.can(Permission.subcontractsManage),
          approve: this.session.can(Permission.subcontractsApprove),
        })
      : null;
  });

  protected readonly step = computed<NextStep | null>(() => {
    const value = this.ready();
    const actions = this.actions();
    return value && actions ? nextStep(value, actions) : null;
  });

  protected readonly hasSteps = computed(() => {
    const can = this.actions();
    return (
      this.step() !== null ||
      (can !== null && (can.edit || can.addVariation || can.complete || can.reopen || can.cancel))
    );
  });

  protected readonly waiting = computed(() => {
    const value = this.ready();
    const actions = this.actions();
    return value && actions ? waitingLine(value, actions, this.step()) : '';
  });

  protected readonly view = computed(() => {
    const value = this.ready();
    if (!value) return null;
    const currency = this.session.currencyCode();
    const zone = this.session.timeZoneId();
    const money = (minor: number) => formatMoney(minor, currency);
    const place = value.subProjectName
      ? `${value.projectName}, ${value.subProjectName}`
      : value.projectName;
    const vat = VAT_WORDS[value.vatTreatment];
    const awarded = value.status === 'Active' || value.status === 'Completed';
    // Only what there is something to say about: what is owed, or once nothing is, what was paid; and the retention.
    const moneyLines: { label: string; amount: string; lead: boolean }[] = [];
    if (awarded) {
      if (value.outstandingMinor > 0)
        moneyLines.push({
          label: 'Owed on certified claims',
          amount: money(value.outstandingMinor),
          lead: true,
        });
      else if (value.paidOnClaimsMinor > 0)
        moneyLines.push({
          label: 'Paid on certified claims',
          amount: money(value.paidOnClaimsMinor),
          lead: false,
        });
      if (value.retentionBalanceMinor > 0)
        moneyLines.push({
          label: 'Retention held until completion',
          amount: money(value.retentionBalanceMinor),
          lead: false,
        });
      if (value.retentionReleasedMinor > 0)
        moneyLines.push({
          label: 'Retention released',
          amount: money(value.retentionReleasedMinor),
          lead: false,
        });
    }
    const terms = [
      { label: 'Subcontractor', text: value.subcontractorName },
      { label: 'Project', text: place },
      { label: 'Counted under', text: value.workItem ?? 'No division yet' },
      { label: `Contract sum, ${vat}`, text: money(value.contractSumMinor) },
      ...(value.variationsMinor === 0
        ? []
        : [
            {
              label: 'Variations',
              text: `${value.variationsMinor > 0 ? '+' : '-'}${money(Math.abs(value.variationsMinor))}`,
            },
          ]),
      { label: 'Retention', text: formatBps(value.retentionBps) },
      { label: 'Withholding tax', text: formatBps(value.withholdingBps) },
      ...(value.vatTreatment === 'Exempt'
        ? []
        : [{ label: 'VAT', text: formatBps(value.vatRateBps) }]),
    ];
    const history: string[] = [];
    if (value.createdByName)
      history.push(
        `Drafted by ${value.createdByName} on ${formatDateTime(value.createdAtUtc, zone)}`,
      );
    if (value.awardedAtUtc)
      history.push(
        `Awarded by ${value.awardedByName ?? 'someone'} on ${formatDateTime(value.awardedAtUtc, zone)}`,
      );
    if (value.completedAtUtc)
      history.push(
        `Completed by ${value.completedByName ?? 'someone'} on ${formatDateTime(value.completedAtUtc, zone)}`,
      );
    if (value.cancelledAtUtc)
      history.push(
        `Cancelled by ${value.cancelledByName ?? 'someone'} on ${formatDateTime(value.cancelledAtUtc, zone)}`,
      );
    return {
      status: SUBCONTRACT_STATUS[value.status],
      about: `${value.number}, ${value.subcontractorName}, for ${place}`,
      certified:
        awarded && value.percentCertifiedBps !== null
          ? `${formatBpsWhole(value.percentCertifiedBps)} certified`
          : '',
      ruler: awarded && value.revisedSumMinor > 0 ? this.ruler(value, vat, currency) : null,
      sum: money(value.revisedSumMinor),
      sumWords: [
        `Contract sum, ${vat}.`,
        value.status === 'Cancelled'
          ? 'It was cancelled, so it does not count in the project.'
          : awarded
            ? ''
            : 'Nothing counts in the project until it is awarded.',
      ]
        .filter(Boolean)
        .join(' '),
      money: moneyLines,
      terms,
      notes: value.notes,
      history,
      cancelReason: value.cancelReason,
      showClaims: value.claims.length > 0 || value.status === 'Active',
      payments: value.payments.map((payment) => ({
        payment,
        what:
          payment.kind === 'RetentionRelease'
            ? 'Retention released'
            : `Claim ${payment.claimNumber}`,
        detail: [formatDate(payment.paidOn), methodLabel(payment.method), payment.reference]
          .filter(Boolean)
          .join(', '),
        amount: money(payment.amountMinor),
        voided: payment.status === 'Voided',
        reason: payment.voidReason,
      })),
      variationsAnswer: `${value.variations.length} recorded, ${value.variationsMinor < 0 ? '-' : '+'}${money(Math.abs(value.variationsMinor))}`,
      variations: value.variations.map((variation) => ({
        id: variation.id,
        text: `${variation.number}. ${variation.description}`,
        date: formatDate(variation.variationDate),
        amount: `${variation.amountMinor < 0 ? '-' : '+'}${money(Math.abs(variation.amountMinor))}`,
      })),
    };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.state.load(id));
    });
  }

  /** How much of the contract sum is certified, on the contract's own basis (before or with VAT). */
  private ruler(value: Subcontract, vat: string, currency: string) {
    const short = (minor: number) => formatMoneyShort(minor, currency);
    const parts: RulerPart[] = [
      {
        fill: 'solid',
        length: value.certifiedWorkMinor,
        name: 'Certified',
        text: short(value.certifiedWorkMinor),
      },
      {
        fill: 'faint',
        length: Math.max(0, value.remainingWorkMinor),
        name: 'Still to claim',
        text: short(value.remainingWorkMinor),
      },
    ];
    return {
      label: `${formatMoney(value.certifiedWorkMinor, currency)} certified of ${formatMoney(value.revisedSumMinor, currency)}, ${vat}.`,
      parts: parts.filter((part) => part.length > 0),
      max: Math.max(value.revisedSumMinor, value.certifiedWorkMinor),
    };
  }

  /** The claim the primary button is already about, so its row doesn't offer the same step a second time. */
  protected readonly stepClaimId = computed(() => {
    const step = this.step();
    return step && 'claimId' in step ? step.claimId : null;
  });

  /** The claim shown open: the one the next step is about, else a draft, else the latest. */
  protected readonly openClaimId = computed(() => {
    const claims = this.ready()?.claims ?? [];
    return (
      this.stepClaimId() ??
      claims.find((claim) => claim.status === 'Draft')?.id ??
      claims.find((claim) => claim.status === 'Certified')?.id ??
      null
    );
  });

  protected runStep(step: NextStep): void {
    const value = this.state.subcontract();
    switch (step.kind) {
      case 'award':
        this.open.set({ kind: 'award' });
        return;
      case 'certify':
      case 'update-claim':
      case 'pay': {
        const claim = value.claims.find((item) => item.id === step.claimId);
        if (!claim) return;
        this.open.set(
          step.kind === 'update-claim' ? { kind: 'claim', claim } : { kind: step.kind, claim },
        );
        return;
      }
      case 'new-claim':
        this.open.set({ kind: 'claim', claim: null });
        return;
      case 'release-retention':
        this.open.set({ kind: 'release' });
    }
  }

  /** The requests the confirm and reason dialogs run, bound to the subcontract as it is now. */
  protected readonly award = () =>
    this.api.award(this.state.subcontract().id, this.state.subcontract().version);
  protected readonly complete = () =>
    this.api.complete(this.state.subcontract().id, this.state.subcontract().version);
  protected readonly reopen = (reason: string) =>
    this.api.reopen(this.state.subcontract().id, reason, this.state.subcontract().version);
  protected readonly cancel = (reason: string) =>
    this.api.cancel(this.state.subcontract().id, reason, this.state.subcontract().version);
  protected readonly addVariation = (variation: {
    description: string;
    amountMinor: number | null;
    variationDate: string;
  }) =>
    this.api.addVariation(this.state.subcontract().id, variation, this.state.subcontract().version);
  protected certify(claim: SubcontractClaim) {
    return () =>
      this.api.certifyClaim(
        this.state.subcontract().id,
        claim.id,
        this.state.subcontract().version,
      );
  }
  protected discard(claim: SubcontractClaim) {
    return (reason: string) =>
      this.api.discardClaim(
        this.state.subcontract().id,
        claim.id,
        reason,
        this.state.subcontract().version,
      );
  }
  protected voidClaim(claim: SubcontractClaim) {
    return (reason: string) =>
      this.api.voidClaim(
        this.state.subcontract().id,
        claim.id,
        reason,
        this.state.subcontract().version,
      );
  }
  protected voidPayment(payment: SubcontractPayment) {
    return (reason: string) =>
      this.api.voidPayment(
        this.state.subcontract().id,
        payment.id,
        reason,
        this.state.subcontract().version,
      );
  }

  protected certifyMessage(claim: SubcontractClaim): string {
    const currency = this.session.currencyCode();
    return (
      `Certifying posts ${formatMoney(claim.grossMinor, currency)} with VAT to the project's cost and makes ` +
      `${formatMoney(claim.netPayableMinor, currency)} payable to ${this.state.subcontract().subcontractorName}.`
    );
  }

  protected done(subcontract: Subcontract, message: string): void {
    this.open.set(null);
    this.state.replace(subcontract);
    this.toast.success(message);
  }

  protected reload(): void {
    this.open.set(null);
    void this.state.reload();
  }
}
