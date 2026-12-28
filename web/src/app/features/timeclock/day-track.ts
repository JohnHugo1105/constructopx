import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { DayBar, DayChart } from './day-scale';

let tracks = 0;

/**
 * One person's day drawn on a scale of hours: a bar from the time in to the time out, or a hatched one to the end of the scale when one of the
 * two is missing. With `labels` it draws the hours under the bars instead. For the eye only: the page says the same times in words.
 */
@Component({
  selector: 'app-day-track',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @if (labels(); as hours) {
      <div class="scale">
        @for (label of hours; track label.at) {
          <span [class.minor]="label.minor" [style.left.%]="label.at">{{ label.text }}</span>
        }
      </div>
    } @else {
      <div class="track">
        @if (bar(); as drawn) {
          <i [class.open]="drawn.open" [style.left.%]="drawn.left" [style.width.%]="drawn.width">
            @if (drawn.open) {
              <svg>
                <defs>
                  <pattern
                    [attr.id]="id"
                    width="7"
                    height="7"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <path d="M0 0V7" stroke="currentColor" stroke-width="4.5" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" [attr.fill]="'url(#' + id + ')'" />
              </svg>
            }
          </i>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

    .track {
      position: relative;
      height: 20px;
      border: 1px solid var(--ruler-edge);
      border-radius: 4px;

      > i {
        position: absolute;
        top: -1px;
        bottom: -1px;
        overflow: hidden;
        border-radius: 4px;
        background: var(--ruler-solid);
      }

      > .open {
        color: var(--ruler-over);
        background: var(--ruler-over-back);
      }
    }

    svg {
      width: 100%;
      height: 100%;
    }

    .scale {
      position: relative;
      height: 18px;
      color: var(--ruler-muted);
      font-size: var(--text-xs);

      > span {
        position: absolute;
        white-space: nowrap;
        transform: translateX(-50%);
      }

      > span:first-child {
        transform: none;
      }

      > span:last-child {
        transform: translateX(-100%);
      }
    }

    .minor {
      display: none;
    }

    /* The hours between are named only where there is room for them. */
    @container (min-width: 17rem) {
      .minor {
        display: inline;
      }
    }
  `,
})
export class DayTrack {
  readonly bar = input<DayBar['bar']>(null);
  readonly labels = input<DayChart['labels'] | null>(null);

  protected readonly id = `open-hours-${++tracks}`;
}
