import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatMoney } from '../../../shared/presentation/money';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { CommitmentPosition, Figures, HealthSignal } from '../costing.models';
import { barWidthPercent, describeRemaining, describeUsed } from '../figures';
import { presentStatus } from '../health';
import { CommitmentLine } from './commitment-line';

/**
 * Budget, spent, remaining and how much is used. The dashboard shows one for all the
 * projects on screen and the Budget tab one for the open project, from the same shape, so the two can never word it differently.
 * Anything projected into it (for example the margins) sits below the figures.
 */
@Component({
  selector: 'app-cost-position',
  imports: [StatusChip, CommitmentLine],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="position" [class.position--meter]="showMeter()">
      <div>
        <dt>Budget</dt>
        <dd class="money">{{ view().budget }}</dd>
      </div>
      <div>
        <dt>Spent</dt>
        <dd class="money">{{ view().spent }}</dd>
      </div>
      <div>
        <dt>Remaining</dt>
        <dd class="money" [class.position__over]="view().remaining.over">
          {{ view().remaining.text }}
        </dd>
      </div>
      <div class="position__used">
        <dt>Used</dt>
        <dd>
          {{ view().used }}
          @if (showMeter()) {
            <svg class="meter" viewBox="0 0 100 100" fill="none" aria-hidden="true">
              <circle cx="50" cy="50" r="44" stroke="var(--color-border)" />
              @if (view().percent > 0) {
                <circle
                  class="meter__arc"
                  cx="50"
                  cy="50"
                  r="44"
                  pathLength="100"
                  stroke-dasharray="100"
                  [attr.stroke-dashoffset]="100 - view().percent"
                />
              }
            </svg>
          }
        </dd>
      </div>
    </dl>
    <div class="position__foot">
      <app-status-chip
        [label]="view().health.label"
        [tone]="view().health.tone"
        [icon]="view().health.icon"
      />
      @if (commitments()) {
        <app-commitment-line [commitments]="commitments()" />
      }
    </div>
    <ng-content />
  `,
  styles: `
    :host {
      display: grid;
      container-type: inline-size;
      gap: var(--space-3);
      grid-template-columns: minmax(0, 1fr);
    }

    .position {
      display: grid;
      gap: var(--space-3);
      align-items: center;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin: 0;
    }

    dt {
      font-size: var(--text-sm);
      color: var(--color-text-muted);
    }

    dd {
      margin: var(--space-1) 0 0;
      font-size: clamp(1rem, 2.35cqi, 1.625rem);
      line-height: 1.25;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.03em;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .position__over {
      color: var(--color-danger);
    }

    .position__foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2) var(--space-4);
      padding-top: var(--space-3);
      border-top: 1px solid var(--color-border);
    }

    .meter {
      display: none;
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
      stroke-width: 7;
    }

    .meter__arc {
      stroke: var(--color-brand);
      stroke-linecap: round;
    }

    @media (prefers-reduced-motion: no-preference) {
      .meter__arc {
        transition: stroke-dashoffset 360ms var(--ease-out);
      }
      @starting-style {
        .meter__arc {
          stroke-dashoffset: 100;
        }
      }
    }

    @container (min-width: 17rem) {
      .position--meter {
        grid-template-columns: 6.75rem minmax(0, 1fr);
        gap: var(--space-2) var(--space-4);
      }

      .position--meter .position__used {
        grid-area: 1 / 1 / 4 / 2;
        display: flex;
        flex-direction: column-reverse;
        position: relative;
        align-items: center;
        justify-content: center;
        aspect-ratio: 1;

        dd {
          margin: 0;
          font-size: var(--text-lg);
        }
      }

      .meter {
        display: block;
      }
    }

    @container (min-width: 39rem) {
      .position {
        grid-template-columns: 7rem repeat(3, minmax(0, 1fr));
        gap: var(--space-6);
      }

      .position--meter .position__used {
        grid-area: 1 / 1 / 2 / 2;
      }
      .position:not(.position--meter) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
      .position > div:nth-child(2),
      .position > div:nth-child(3) {
        padding-inline-start: var(--space-4);
        border-left: 1px solid var(--color-border);
      }
    }
  `,
})
export class CostPosition {
  readonly figures = input.required<Figures>();
  /** What is committed but not yet invoiced, with the forecast it gives; leave it out (or null) when nothing is. */
  readonly commitments = input<CommitmentPosition | null | undefined>(null);
  /** The worst-of-all-signals verdict for the chip; without it the chip shows the plain health of the figures. */
  readonly status = input<HealthSignal | null | undefined>(null);
  /** Hide the bar when nothing is budgeted and nothing is spent: an empty bar says nothing. */
  readonly hideEmptyBar = input(true);

  private readonly session = inject(SessionState);

  protected readonly view = computed(() => {
    const figures = this.figures();
    const currency = this.session.currencyCode();
    return {
      budget: formatMoney(figures.budgetMinor, currency),
      spent: formatMoney(figures.actualMinor, currency),
      remaining: describeRemaining(figures.remainingMinor, currency),
      used: describeUsed(figures.usedBps),
      percent: barWidthPercent(figures.usedBps),
      health: presentStatus(this.status(), figures.health, currency),
    };
  });

  protected readonly showMeter = computed(() => {
    const used = this.figures().usedBps;
    return (
      used !== null &&
      used <= 10_000 &&
      !(this.hideEmptyBar() && this.figures().health === 'NoActivity')
    );
  });
}
