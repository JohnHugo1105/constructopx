import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { SessionState } from '../../core/session/session-state';
import { formatMoneyShort } from '../../shared/presentation/money';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { ProjectOutlook } from './outlook.models';

/** How many divisions show at first, those whose costs and work differ most; the rest are one tap away. */
const ROWS_WIDE = 5;
const ROWS_PHONE = 3;

/**
 * What each division has cost beside what its recorded work is worth. The two bars of a division share one scale with every other, so the
 * one that is out of step stands out. The amounts are written beside the bars.
 */
@Component({
  selector: 'app-division-gaps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="gaps-title">
      <div class="panel__head">
        <div>
          <h2 class="panel__title" id="gaps-title">Spent against work done</h2>
          <p class="text-muted">{{ view().total }}</p>
        </div>
        <ul class="key" aria-hidden="true">
          <li><i></i>Spent</li>
          <li><i class="work"></i>Work done</li>
        </ul>
      </div>
      <ul class="rows">
        @for (row of view().rows; track row.name) {
          <li class="gap">
            <span class="gap__name">
              <b>{{ row.name }}</b>
              <span class="text-muted">{{ row.words }}</span>
            </span>
            <span class="gap__bars" aria-hidden="true">
              <i [style.width.%]="row.spentWidth"></i>
              <i class="work" [style.width.%]="row.workWidth"></i>
            </span>
            <span class="gap__amounts">
              <span><span class="visually-hidden">Spent </span>{{ row.spent }}</span>
              <span><span class="visually-hidden">Work done </span>{{ row.work }}</span>
            </span>
          </li>
        }
      </ul>
      @if (view().hidden > 0) {
        <button type="button" class="rows__more" (click)="showAll.set(true)">
          Show {{ view().hidden }} more
        </button>
      }
    </section>
  `,
  styles: `
    .key {
      display: flex;
      gap: 16px;
      font-size: var(--text-sm);
    }
    .key li {
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .key i {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      background: var(--ruler-solid);
    }
    .key .work {
      background: var(--ruler-soft);
    }
    .gap {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px 16px;
      align-items: center;
      padding: 11px 14px;
    }
    .gap__name b {
      display: block;
      font-weight: 600;
      line-height: 1.35;
    }
    .gap__name .text-muted {
      font-size: var(--text-sm);
    }
    .gap__bars {
      display: grid;
      grid-row: 2;
      grid-column: 1 / -1;
      gap: 2px;
    }
    .gap__bars i {
      min-width: 2px;
      height: 10px;
      border-radius: 0 3px 3px 0;
      background: var(--ruler-solid);
    }
    .gap__bars .work {
      background: var(--ruler-soft);
    }
    .gap__amounts {
      display: grid;
      font-size: var(--text-sm);
      font-variant-numeric: tabular-nums;
      line-height: 1.35;
      text-align: right;
    }
    @media (min-width: 48rem) {
      .gap {
        grid-template-columns: 218px minmax(0, 1fr) 86px;
        padding-inline: 20px;
      }
      .gap__bars {
        grid-row: 1;
        grid-column: 2;
      }
      .gap__amounts {
        grid-column: 3;
      }
    }
  `,
})
export class DivisionGaps {
  private readonly session = inject(SessionState);
  private readonly viewport = inject(Viewport);

  /** Its divisions come with the one whose costs are furthest ahead of its work first. */
  readonly outlook = input.required<ProjectOutlook>();

  protected readonly showAll = signal(false);

  protected readonly view = computed(() => {
    const currency = this.session.currencyCode();
    const short = (minor: number) => formatMoneyShort(minor, currency);
    const { divisions, position, earnedMinor } = this.outlook();
    const used = divisions.filter((item) => item.actualMinor > 0 || (item.earnedMinor ?? 0) > 0);
    const longest = Math.max(
      1,
      ...used.map((item) => Math.max(item.actualMinor, item.earnedMinor ?? 0)),
    );
    const room = this.viewport.isTablet() ? ROWS_WIDE : ROWS_PHONE;
    const shown = this.showAll() || used.length <= room + 1 ? used : used.slice(0, room);

    return {
      total: `${short(position.actualMinor)} spent for ${short(earnedMinor ?? 0)} of recorded work`,
      hidden: used.length - shown.length,
      rows: shown.map((item) => {
        const work = item.earnedMinor ?? 0;
        const ahead = item.aheadMinor ?? 0;
        return {
          name: item.name,
          spent: short(item.actualMinor),
          work: short(work),
          spentWidth: (item.actualMinor / longest) * 100,
          workWidth: (work / longest) * 100,
          words:
            work === 0
              ? 'No progress recorded'
              : ahead > 0
                ? `${short(ahead)} ahead of the work`
                : ahead < 0
                  ? `${short(-ahead)} less than the work is worth`
                  : 'In step with the work',
        };
      }),
    };
  });
}
