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
import { formatMoney } from '../../../shared/presentation/money';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { describeClassification, formatQuantity } from '../costing-labels';
import { BudgetLine } from '../costing.models';
import { lineFacts } from '../ui/line-facts';
import { LinePanel } from '../ui/line-panel';

/** One budget line as its row says it. */
export interface BudgetLineRow {
  readonly line: BudgetLine;
  /** "1,200 m² × ₱520.00, 9300 Tile". */
  readonly about: string;
  readonly gross: string;
  readonly removed: boolean;
}

/**
 * The budget lines of one page, a row each: what it is and its total. A row opens everything on record about the line, with Edit and Void
 * for the people who may. It only shows what it is given and reports the two; the Budget tab owns the data and the dialogs.
 */
@Component({
  selector: 'app-budget-lines-list',
  imports: [StatusChip, LinePanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './budget-lines-list.html',
  styles: `
    :host {
      display: block;
    }
    .line__total {
      font-weight: 600;
    }
    /* A voided line stays listed (when asked for) but is plainly out of the totals. */
    .line--voided :is(.list-row__title, .line__total) {
      color: var(--color-text-muted);
      text-decoration: line-through;
    }
  `,
})
export class BudgetLinesList {
  readonly lines = input.required<readonly BudgetLine[]>();
  /** Offer Edit and Void. The tab turns this off for people who cannot write, for archived projects and for a locked budget. */
  readonly canWrite = input(false);
  /** Why nothing can be done with a line, said where somebody goes to change it: "The budget is locked. …". */
  readonly readOnlyNote = input('');

  readonly edit = output<BudgetLine>();
  readonly remove = output<BudgetLine>();

  protected readonly opened = signal<BudgetLine | null>(null);
  private readonly session = inject(SessionState);

  protected readonly rows = computed<BudgetLineRow[]>(() => {
    const currency = this.session.currencyCode();
    return this.lines().map((line) => ({
      line,
      about: [
        `${formatQuantity(line.quantity)} ${line.unit} × ${formatMoney(line.unitCostMinor, currency)}`,
        describeClassification(line),
        line.subProjectName,
      ]
        .filter(Boolean)
        .join(', '),
      gross: formatMoney(line.grossMinor, currency),
      removed: line.status === 'Removed',
    }));
  });

  protected facts(line: BudgetLine) {
    return lineFacts(line, this.session.currencyCode(), [['Added by', line.changeOrderNumber]]);
  }

  /** The panel gives way to what was chosen in it. */
  protected choose(action: OutputEmitterRef<BudgetLine>, line: BudgetLine): void {
    this.opened.set(null);
    action.emit(line);
  }
}
