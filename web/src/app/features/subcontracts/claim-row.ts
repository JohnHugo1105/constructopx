import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Waterfall } from '../../shared/ui/waterfall/waterfall';
import {
  SubcontractActions,
  VAT_WORDS,
  claimLook,
  claimName,
  claimSum,
} from './subcontract-presentation';
import { Subcontract, SubcontractClaim } from './subcontracts.models';

/** What a person can ask for from one claim. */
export type ClaimAsk = 'claim' | 'discard' | 'pay' | 'void-claim';

/**
 * One claim of a subcontractor: what it is, where it stands and what is left to pay in its row, and how it adds up underneath, with the
 * steps the person may take on it. A step the page's main button already offers (`leading`) is not offered twice.
 */
@Component({
  selector: 'app-claim-row',
  imports: [RouterLink, StatusChip, Waterfall],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let row = view();
    <details class="list-fold" [open]="open()">
      <summary class="list-row list-row--plain" [class.list-row--void]="row.voided">
        <span class="list-row__text">
          <span class="list-row__title">{{ row.name }}</span>
          <span class="list-row__sub">{{ row.dates }}</span>
        </span>
        <span class="list-row__tag">
          <app-status-chip [label]="row.look.label" [tone]="row.look.tone" [icon]="row.look.icon" />
        </span>
        <span class="list-row__end">
          <b>{{ row.amount }}</b>
          <span class="list-row__note">{{ row.about }}</span>
        </span>
      </summary>
      <div class="list-fold__body">
        <app-waterfall [steps]="row.sum" />
        <p class="text-muted text-small">{{ row.work }}</p>
        @if (claim().isStale) {
          <p>
            Certified work changed after this draft was made. Save it again to bring it up to date.
          </p>
        }
        @if (row.reason) {
          <p>Reason: {{ row.reason }}</p>
        }
        @if (row.posted || row.steps.length > 0) {
          <div class="cluster">
            @for (step of row.steps; track step.ask) {
              <button type="button" class="text-link" (click)="asked.emit(step.ask)">
                {{ step.label }}
              </button>
            }
            @if (row.posted) {
              <a class="text-link" [routerLink]="['/projects', subcontract().projectId, 'costs']"
                >See it in the project's costs</a
              >
            }
          </div>
        }
      </div>
    </details>
  `,
})
export class ClaimRow {
  readonly subcontract = input.required<Subcontract>();
  readonly claim = input.required<SubcontractClaim>();
  readonly can = input.required<SubcontractActions>();
  /** Shown open: the claim the page is about now. */
  readonly open = input(false);
  /** The page's main button is already about this claim. */
  readonly leading = input(false);
  readonly asked = output<ClaimAsk>();

  private readonly currency = inject(SessionState).currencyCode;

  protected readonly view = computed(() => {
    const claim = this.claim();
    const subcontract = this.subcontract();
    const can = this.can();
    const money = (minor: number) => formatMoney(minor, this.currency());
    const certified = claim.status === 'Certified';
    const owed = certified && claim.outstandingMinor > 0;
    const vat =
      subcontract.vatTreatment === 'Exempt' ? '' : ` (${VAT_WORDS[subcontract.vatTreatment]})`;
    const steps: { ask: ClaimAsk; label: string }[] = [];
    if (claim.status === 'Draft' && can.editDraft)
      steps.push({ ask: 'claim', label: 'Edit claim' }, { ask: 'discard', label: 'Discard claim' });
    if (owed && can.pay && !this.leading()) steps.push({ ask: 'pay', label: 'Record payment' });
    if (can.voidableClaimId === claim.id) steps.push({ ask: 'void-claim', label: 'Void claim' });
    return {
      name: claimName(claim),
      look: claimLook(claim),
      dates: `${formatDate(claim.claimDate)}, work up to ${formatDate(claim.periodEnd)}`,
      amount: money(owed ? claim.outstandingMinor : claim.netPayableMinor),
      about: owed
        ? 'still owed'
        : certified
          ? 'paid'
          : claim.status === 'Draft'
            ? 'to pay once certified'
            : '',
      voided: claim.status === 'Voided',
      posted: certified,
      reason: claim.voidReason,
      sum: claimSum(claim, subcontract, this.currency()),
      work: `${money(claim.cumulativeWorkMinor)} of work is done to date and ${money(claim.previousCumulativeMinor)} of it was certified before${vat}.`,
      steps,
    };
  });
}
