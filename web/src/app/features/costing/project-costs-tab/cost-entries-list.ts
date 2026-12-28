import {
  ChangeDetectionStrategy,
  Component,
  OutputEmitterRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatDate } from '../../../shared/presentation/business-time';
import { formatMoney } from '../../../shared/presentation/money';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import {
  OriginPresentation,
  describeClassification,
  presentOrigin,
  systemMadeNote,
} from '../costing-labels';
import { CostEntry } from '../costing.models';
import { lineFacts } from '../ui/line-facts';
import { LinePanel } from '../ui/line-panel';

/** One cost as its row says it. */
export interface CostEntryRow {
  readonly entry: CostEntry;
  /** "Cebu Plumbing Supply, invoice CPS-7781". */
  readonly source: string;
  /** "19 Dec 2026, Cebu Plumbing Supply". */
  readonly from: string;
  /** What a phone leaves to the panel: ", invoice CPS-7781, Tower A, 15200 Process Piping". */
  readonly more: string;
  /** Where a system-made cost came from. A cost somebody recorded carries no chip. */
  readonly origin: OriginPresentation | null;
  readonly gross: string;
  readonly voided: boolean;
  /** Where to correct a system-made cost, or why this one was voided. */
  readonly note: string;
  readonly canEdit: boolean;
  readonly canVoid: boolean;
}

/**
 * The costs of one page, a row each: what it was, when and from whom, and the total. A row opens everything on record about it. A cost made
 * by payroll, stock or a claim says there where to correct it; one recorded by hand can be edited or voided by people who may write. It
 * reports Edit and Void; the Costs tab owns the data and the dialogs.
 */
@Component({
  selector: 'app-cost-entries-list',
  imports: [StatusChip, LinePanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cost-entries-list.html',
  styles: `
    :host {
      display: block;
    }
    .entry__total {
      font-weight: 600;
    }
    /* A voided cost stays listed (when asked for) but is plainly out of the totals. */
    .entry--voided :is(.list-row__title, .entry__total) {
      color: var(--color-text-muted);
      text-decoration: line-through;
    }
  `,
})
export class CostEntriesList {
  readonly entries = input.required<readonly CostEntry[]>();
  /** Offer Edit and Void. The tab turns this off for people who cannot write and for archived projects. */
  readonly canWrite = input(false);

  readonly edit = output<CostEntry>();
  readonly voidEntry = output<CostEntry>();

  protected readonly opened = signal<CostEntryRow | null>(null);
  private readonly session = inject(SessionState);

  protected readonly rows = computed<CostEntryRow[]>(() => {
    const currency = this.session.currencyCode();
    const canWrite = this.canWrite();
    return this.entries().map((entry) => {
      const voided = entry.status === 'Voided';
      const manual = entry.origin === 'Manual';
      const invoice = entry.invoiceNumber ? `invoice ${entry.invoiceNumber}` : '';
      const work = entry.wbsCode === null ? '' : describeClassification(entry);
      const origin = manual ? null : presentOrigin(entry.origin);
      const place = entry.subProjectName ?? '';
      // Its chip already says that a payroll cost comes from Payroll; the sub-project is what tells two of them apart.
      const dealer = entry.sourceDealer === origin?.label ? '' : entry.sourceDealer;
      return {
        entry,
        source: [entry.sourceDealer, invoice].filter(Boolean).join(', '),
        from: [formatDate(entry.entryDate), dealer || place].filter(Boolean).join(', '),
        more: [invoice, dealer ? place : '', work]
          .filter(Boolean)
          .map((part) => `, ${part}`)
          .join(''),
        origin,
        gross: formatMoney(entry.grossMinor, currency),
        voided,
        note: voided
          ? `Voided: ${entry.voidReason ?? 'no reason given'}`
          : manual
            ? ''
            : `${systemMadeNote(entry.origin)}.`,
        canEdit: canWrite && entry.canEdit && !voided,
        canVoid: canWrite && manual && !voided,
      };
    });
  });

  protected facts(entry: CostEntry) {
    return lineFacts(entry, this.session.currencyCode(), [['Order', entry.purchaseOrderNumber]]);
  }

  /** The panel gives way to what was chosen in it. */
  protected choose(action: OutputEmitterRef<CostEntry>, entry: CostEntry): void {
    this.opened.set(null);
    action.emit(entry);
  }
}
