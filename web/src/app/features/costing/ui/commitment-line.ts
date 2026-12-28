import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatMoney } from '../../../shared/presentation/money';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { CommitmentPosition, Health } from '../costing.models';

/**
 * What the chip says for each judgement of "spent and ordered" against the budget. Only one that needs a look gets a chip; "on track" is the
 * quiet default. Worded as spent plus ordered, not "forecast", so it is never mistaken for the progress forecast (cost to finish).
 */
const FORECAST_WORDS: Partial<Record<Health, string>> = {
  OverBudget: 'Over budget once orders are paid',
  NearLimit: 'Near the limit once orders are paid',
  Unbudgeted: 'Ordered with no budget',
};

/**
 * "Ordered, not billed ₱x. Spent and ordered ₱y": what approved orders and awarded subcontracts still promise, and what the projects have
 * cost once that is counted. Shows nothing when nothing is promised, so a company without open orders carries no extra figures.
 */
@Component({
  selector: 'app-commitment-line',
  imports: [StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (view(); as v) {
      <p class="commitments">
        <span class="nowrap"
          >Ordered, not billed <span class="money">{{ v.committed }}</span></span
        >
        <span class="nowrap"
          >Spent and ordered <span class="money">{{ v.forecast }}</span></span
        >
        @if (v.chip; as chip) {
          <app-status-chip [label]="chip.label" [tone]="chip.tone" [icon]="chip.icon" />
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .commitments {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-4);
      margin: 0;
      font-size: var(--text-sm);
    }

    .nowrap {
      white-space: nowrap;
    }
  `,
})
export class CommitmentLine {
  readonly commitments = input<CommitmentPosition | null | undefined>(null);

  private readonly session = inject(SessionState);

  protected readonly view = computed(() => {
    const position = this.commitments();
    if (!position) return null;
    const currency = this.session.currencyCode();
    const words = FORECAST_WORDS[position.forecastHealth];
    return {
      committed: formatMoney(position.committedMinor, currency),
      forecast: formatMoney(position.forecastMinor, currency),
      // A forecast is a warning, not a fact: the warning tone, never the danger one that over-spent budgets use.
      chip: words ? { label: words, tone: 'warning' as const, icon: 'warning' as const } : null,
    };
  });
}
