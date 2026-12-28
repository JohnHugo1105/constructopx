import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { nameColumns, shareOf, tickPath } from './ruler-scale';

/**
 * How a length of the bar is drawn. "hatched" is for what should not be there, so it is told apart without its colour; "asked" is what is
 * being decided, outlined because it is not part of the figures yet.
 */
export type RulerFill = 'solid' | 'soft' | 'faint' | 'hatched' | 'asked' | 'open';

/** One length of the bar and the line that explains it. */
export interface RulerPart {
  readonly fill: RulerFill;
  /** In the unit of the scale. The parts are laid end to end from zero. */
  readonly length: number;
  readonly name: string;
  /** A shorter name for phones. */
  readonly short?: string;
  /** The figure as the person reads it. */
  readonly text: string;
  /** What the length means, shown when the person asks. */
  readonly note?: string;
}

/** A named point on the scale. */
export interface RulerMark {
  readonly at: number;
  readonly name: string;
  readonly text: string;
  readonly over?: boolean;
}

/** The distance between two points, drawn as a dimension line above the bar. */
export interface RulerGap {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

let rulers = 0;

/**
 * One measured bar: lengths laid end to end on a scale, marks with their names under it, and the distance that matters above it. It
 * knows nothing about money or hours; the page says what each length is and gives the figures as text. A screen reader hears `label`.
 */
@Component({
  selector: 'app-ruler',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="img" [attr.aria-label]="label()">
      @if (gap(); as distance) {
        <div class="top condensed" [class.top--over]="distance.over">
          <span class="gap__text" [style.--middle]="distance.middle + '%'">{{
            distance.text
          }}</span>
          <span
            class="gap"
            aria-hidden="true"
            [style.left.%]="distance.left"
            [style.width.%]="distance.width"
          >
            <i></i>
            @if (distance.width > 4) {
              <svg viewBox="0 0 8 11"><path d="M0 5.5L8 1.5v8z" /></svg>
              <svg viewBox="0 0 8 11"><path d="M8 5.5L0 1.5v8z" /></svg>
            }
          </span>
        </div>
      }
      <div class="bar">
        @for (part of drawn(); track part.name) {
          <span
            [class]="'part part--' + part.fill"
            [class.part--dim]="chosen() !== null && chosen() !== part.name"
            [style.width.%]="part.width"
          >
            @if (part.fill === 'hatched') {
              <svg class="hatch" aria-hidden="true">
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
          </span>
        }
        @for (mark of pins(); track mark.name) {
          @if (mark.left < 99.5) {
            <i class="pin" [class.pin--over]="mark.over" [style.left.%]="mark.left"></i>
          }
        }
      </div>
      @if (size() === 'lead') {
        <svg class="ticks" viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true">
          <path [attr.d]="ticks()" />
        </svg>
      }
      @if (size() !== 'mini' && pins().length > 0) {
        <div class="names condensed" [style.grid-template-columns]="columns()">
          @for (
            mark of pins();
            track mark.name;
            let first = $first;
            let last = $last;
            let count = $count
          ) {
            @if ((!first || count === 1) && (mark.left <= 99 || !last || count < 3)) {
              <span></span>
            }
            <span class="name" [class.name--end]="(first && count > 1) || mark.left > 99">
              {{ mark.name }}<b>{{ mark.text }}</b>
            </span>
          }
        </div>
      }
    </div>
    @if (size() !== 'mini') {
      <ul class="key">
        @for (part of parts(); track part.name) {
          <li>
            @if (part.note) {
              <button
                type="button"
                class="key__item key__item--more"
                [attr.aria-expanded]="chosen() === part.name"
                (click)="choose(part.name)"
              >
                <i [class]="'swatch part--' + part.fill"></i>
                <span>
                  <span class="wide-only">{{ part.name }}</span>
                  <span class="phone-only">{{ part.short ?? part.name }}</span>
                  <b>{{ part.text }}</b>
                </span>
              </button>
            } @else {
              <span class="key__item">
                <i [class]="'swatch part--' + part.fill"></i>
                <span
                  >{{ part.name }}<b>{{ part.text }}</b></span
                >
              </span>
            }
          </li>
        }
      </ul>
      @if (note(); as words) {
        <p class="note" role="status">{{ words }}</p>
      }
    }
  `,
  styleUrl: './ruler.scss',
  host: { '[class]': "'ruler ruler--' + size()" },
})
export class Ruler {
  /** The whole ruler in one sentence, for people who cannot see it. */
  readonly label = input.required<string>();
  readonly parts = input.required<readonly RulerPart[]>();
  /** What the full length of the bar stands for. */
  readonly max = input.required<number>();
  readonly marks = input<readonly RulerMark[]>([]);
  readonly distance = input<RulerGap | null>(null);
  readonly size = input<'lead' | 'plain' | 'mini'>('lead');

  protected readonly id = `ruler-hatch-${++rulers}`;
  /** The name of the part whose explanation is open. */
  protected readonly chosen = signal<string | null>(null);

  protected readonly drawn = computed(() =>
    this.parts()
      .filter((part) => part.length > 0)
      .map((part) => ({ ...part, width: shareOf(part.length, this.max()) })),
  );
  protected readonly pins = computed(() =>
    this.marks()
      .map((mark) => ({ ...mark, left: shareOf(mark.at, this.max()) }))
      .sort((a, b) => a.left - b.left),
  );
  protected readonly columns = computed(() => nameColumns(this.pins().map((pin) => pin.left)));
  protected readonly ticks = computed(() => tickPath(this.max()));
  protected readonly gap = computed(() => {
    const distance = this.distance();
    if (!distance) return null;
    const left = shareOf(distance.from, this.max());
    const right = shareOf(distance.to, this.max());
    return {
      text: distance.text,
      left,
      width: right - left,
      middle: (left + right) / 2,
      over: this.marks().some((mark) => mark.over && mark.at === distance.to),
    };
  });
  protected readonly note = computed(
    () => this.parts().find((part) => part.name === this.chosen())?.note ?? null,
  );

  protected choose(name: string): void {
    this.chosen.update((current) => (current === name ? null : name));
  }
}
