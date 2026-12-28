import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { formatDate } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { ScrollRegion } from '../../shared/ui/scroll-region/scroll-region';
import { injectMinWidth } from '../../shared/ui/viewport/container-width';
import { currentPoint, curveGeometry, curveReadings, curveSummary } from './schedule-presentation';
import { ScheduleCurve, ScheduleCurvePoint } from './schedule.models';

/**
 * Planned, baseline, done and spent over time, drawn in the app (no chart library). The slider under it, or a finger or pointer on the
 * lines, reads the amounts of any date the server sent; the same figures are one tap away as a table. Each line has its own style as well
 * as its own colour. Every figure is the server's; this only draws them.
 */
@Component({
  selector: 'app-s-curve-chart',
  imports: [ScrollRegion],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'panel' },
  template: `
    <div class="panel__head">
      <h2 class="panel__title" id="curve-heading">Plan, work done and spending</h2>
      @if (curve().points.length > 0) {
        <button type="button" class="text-link" (click)="asTable.set(!asTable())">
          {{ asTable() ? 'Show as a chart' : 'Show as a table' }}
        </button>
      }
    </div>
    @if (asTable()) {
      <app-scroll-region label="Plan, work done and spending by date">
        <table class="data-table">
          <caption class="visually-hidden">
            Planned work, work done and money spent, added up over time
          </caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" class="num">Planned</th>
              @if (curve().hasBaseline) {
                <th scope="col" class="num">Baseline</th>
              }
              <th scope="col" class="num">Work done</th>
              <th scope="col" class="num">Spent</th>
            </tr>
          </thead>
          <tbody>
            @for (point of curve().points; track point.date) {
              <tr>
                <th scope="row">{{ dateOf(point) }}</th>
                <td class="num">{{ money(point.plannedMinor) }}</td>
                @if (curve().hasBaseline) {
                  <td class="num">{{ money(point.baselinePlannedMinor) }}</td>
                }
                <td class="num">{{ money(point.earnedMinor) }}</td>
                <td class="num">{{ money(point.actualMinor) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </app-scroll-region>
    } @else {
      <div class="panel__body stack">
        <p>{{ summary() }}</p>
        @if (geometry(); as chart) {
          <dl class="legend">
            @for (reading of readings(); track reading.key) {
              <div>
                <dt>
                  <svg width="22" height="8" aria-hidden="true">
                    <line x1="1" y1="4" x2="21" y2="4" [class]="'line line--' + reading.key" />
                  </svg>
                  {{ reading.label }}
                </dt>
                <dd>{{ reading.text }}</dd>
              </div>
            }
          </dl>
          <div class="plot">
            <div class="money" aria-hidden="true">
              @for (tick of chart.yTicks; track tick.at) {
                <span [style.top.%]="tick.at">{{ tick.label }}</span>
              }
            </div>
            <div
              class="area"
              role="img"
              [attr.aria-label]="'Line chart. ' + summary()"
              (pointerdown)="point($event)"
              (pointermove)="point($event)"
            >
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                @for (tick of chart.yTicks; track tick.at) {
                  <line
                    class="grid"
                    x1="0"
                    x2="1000"
                    [attr.y1]="tick.at * 10"
                    [attr.y2]="tick.at * 10"
                  />
                }
                @for (series of chart.series; track series.key) {
                  <polyline [class]="'line line--' + series.key" [attr.points]="series.points" />
                }
              </svg>
              @if (chart.todayAt !== null) {
                <span
                  class="today"
                  [class.today--end]="chart.todayAt > 80"
                  [style.left.%]="chart.todayAt"
                >
                  Today
                </span>
              }
              <i class="cross" [style.left.%]="chart.places[at()]"></i>
              @for (reading of readings(); track reading.key) {
                @if (reading.top !== null) {
                  <i
                    [class]="'dot dot--' + reading.key"
                    [style.left.%]="chart.places[at()]"
                    [style.top.%]="reading.top"
                  ></i>
                }
              }
            </div>
            <div class="months" aria-hidden="true">
              @for (tick of chart.xTicks; track tick.at) {
                <span [style.left.%]="tick.at">{{ tick.label }}</span>
              }
            </div>
          </div>
          <label class="reader">
            <span
              >Amounts on <b>{{ dateOf(curve().points[at()]!) }}</b></span
            >
            <input
              type="range"
              min="0"
              step="1"
              [max]="curve().points.length - 1"
              [value]="at()"
              [attr.aria-valuetext]="spoken()"
              (input)="slide($event)"
            />
          </label>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 22px;
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
    .legend dt {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
    }
    .legend dd {
      margin: 0;
      font-weight: 600;
    }
    .plot {
      --money: 52px;

      display: grid;
      grid-template-columns: var(--money) minmax(0, 1fr);
      grid-template-rows: 230px 26px;
      margin-top: 10px;
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-stretch: var(--stretch-condensed);
    }
    .money,
    .area,
    .months {
      position: relative;
    }
    .months {
      grid-column: 2;
    }
    .money span {
      position: absolute;
      right: 9px;
      white-space: nowrap;
      transform: translateY(-50%);
    }
    .months span {
      position: absolute;
      top: 5px;
      white-space: nowrap;
    }
    /* Sideways reads the chart, up and down still scrolls the page. */
    .area {
      cursor: crosshair;
      touch-action: pan-y;
    }
    .area svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .grid {
      stroke: var(--color-border);
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }
    /* Each line differs in style as well as colour. */
    .line {
      fill: none;
      stroke-width: 2;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .line--planned {
      stroke: var(--chart-plan);
    }
    .line--baseline {
      stroke: var(--chart-plan);
      stroke-dasharray: 2 5;
    }
    .line--earned {
      stroke: var(--chart-done);
      stroke-width: 3.5;
    }
    .line--actual {
      stroke: var(--chart-spent);
      stroke-dasharray: 8 5;
    }
    .today {
      position: absolute;
      top: -18px;
      bottom: 0;
      padding-left: 5px;
      /* allow-one-side-border: the line that marks today is a data mark of the chart. */
      border-left: 1px dashed var(--color-text-muted);
      line-height: 1;
      pointer-events: none;
    }
    .today--end {
      padding: 0 5px 0 0;
      /* allow-one-side-border: the line that marks today is a data mark of the chart. */
      border-right: 1px dashed var(--color-text-muted);
      border-left: 0;
      transform: translateX(-100%);
    }
    .cross {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 1px;
      background: var(--color-text);
      pointer-events: none;
    }
    .dot {
      position: absolute;
      width: 12px;
      height: 12px;
      margin: -6px 0 0 -6px;
      border: 2px solid var(--color-surface);
      border-radius: 50%;
      background: var(--chart-plan);
      pointer-events: none;
    }
    .dot--earned {
      background: var(--chart-done);
    }
    .dot--actual {
      background: var(--chart-spent);
    }
    .reader {
      display: block;
      padding-left: 44px;
    }
    .reader span {
      padding-left: 8px;
    }
    .reader input {
      display: block;
      width: 100%;
      height: var(--touch-target);
      margin: 0;
      accent-color: var(--color-brand);
      cursor: pointer;
    }
  `,
})
export class SCurveChart {
  readonly curve = input.required<ScheduleCurve>();
  readonly currency = input.required<string>();

  protected readonly asTable = signal(false);

  /** Fewer month names on a narrow plot. */
  private readonly wide = injectMinWidth(36);
  protected readonly geometry = computed(() =>
    curveGeometry(this.curve(), this.currency(), this.wide() ? 7 : 4),
  );
  protected readonly summary = computed(() => curveSummary(this.curve(), this.currency()));

  /** Which of the server's dates is being read; today to begin with. */
  protected readonly at = linkedSignal(() => {
    const now = currentPoint(this.curve());
    return now ? this.curve().points.indexOf(now) : 0;
  });
  protected readonly readings = computed(() => {
    const chart = this.geometry();
    return chart ? curveReadings(this.curve(), this.at(), chart.topMinor, this.currency()) : [];
  });
  protected readonly spoken = computed(() =>
    [
      this.dateOf(this.curve().points[this.at()]!),
      ...this.readings().map((reading) => `${reading.label} ${reading.text}`),
    ].join(', '),
  );

  protected slide(event: Event): void {
    this.at.set(Number((event.target as HTMLInputElement).value));
  }

  /** Reads the date nearest to the pointer. */
  protected point(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const places = this.geometry()?.places;
    if (!places || box.width === 0) return;
    const place = ((event.clientX - box.left) / box.width) * 100;
    let nearest = 0;
    places.forEach((item, index) => {
      if (Math.abs(item - place) < Math.abs(places[nearest]! - place)) nearest = index;
    });
    this.at.set(nearest);
  }

  protected money(minor: number | null): string {
    return minor === null ? 'Not yet' : formatMoney(minor, this.currency());
  }

  protected dateOf(point: ScheduleCurvePoint): string {
    return point.isToday ? `${formatDate(point.date)} (today)` : formatDate(point.date);
  }
}
