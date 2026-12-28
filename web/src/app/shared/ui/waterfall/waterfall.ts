import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One line of a sum: an amount of its own ("whole"), something taken off the one above it ("less"), or what is still owed ("owed"). */
export interface SumStep {
  readonly kind: 'whole' | 'less' | 'owed';
  readonly name: string;
  /** The figure as the person reads it. */
  readonly text: string;
  /** Its size, in the unit every line shares. */
  readonly size: number;
  /** What the line means, under its name. */
  readonly note?: string;
  /** A result people look for. */
  readonly strong?: boolean;
}

/**
 * A sum written out line by line, each with its length drawn to scale: what is taken off sits at the end of what it is taken from, so the
 * result can be seen as well as read. It knows nothing about money; the page gives every figure as text. The bars are for the eye only: a
 * screen reader hears the names and the figures.
 */
@Component({
  selector: 'app-waterfall',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="sum">
      @for (step of drawn(); track step.name) {
        <div class="step" [class.step--strong]="step.strong">
          <dt>
            {{ step.name }}
            @if (step.note) {
              <span class="note">{{ step.note }}</span>
            }
          </dt>
          <dd class="track" aria-hidden="true">
            <i
              [class]="'bar bar--' + step.kind"
              [style.left.%]="step.left"
              [style.width.%]="step.width"
            ></i>
          </dd>
          <dd class="amount">{{ step.text }}</dd>
        </div>
      }
    </dl>
  `,
  styles: `
    :host {
      display: block;
    }

    .sum {
      display: grid;
      gap: 12px;
    }

    .step {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 3px 12px;
      align-items: baseline;
    }

    .note {
      display: block;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 400;
      line-height: 1.4;
      text-wrap: pretty;
    }

    .amount {
      font-variant-numeric: tabular-nums;
      text-align: right;
      white-space: nowrap;
    }

    .step--strong {
      font-weight: 600;
    }

    .track {
      position: relative;
      grid-row: 2;
      grid-column: 1 / -1;
      height: 12px;
    }

    .bar {
      position: absolute;
      inset-block: 0;
      min-width: 2px;
      border-radius: 3px;
      background: var(--ruler-solid);
    }

    .bar--less {
      background: var(--ruler-soft);
    }

    .bar--owed {
      background: var(--ruler-over);
    }

    @media (min-width: 48rem) {
      .step {
        grid-template-columns: 200px minmax(0, 1fr) 132px;
        gap: 12px;
      }

      .track {
        grid-row: 1;
        grid-column: 2;
        align-self: start;
        height: 18px;
        margin-top: 2px;
      }

      .amount {
        grid-column: 3;
      }
    }
  `,
})
export class Waterfall {
  readonly steps = input.required<readonly SumStep[]>();

  protected readonly drawn = computed(() => {
    const steps = this.steps();
    const full = Math.max(1, ...steps.map((step) => step.size));
    let end = 0;
    return steps.map((step) => {
      const from = step.kind === 'less' ? Math.max(0, end - step.size) : 0;
      const to = step.kind === 'less' ? end : step.size;
      end = step.kind === 'less' ? from : to;
      return { ...step, left: (from / full) * 100, width: ((to - from) / full) * 100 };
    });
  });
}
