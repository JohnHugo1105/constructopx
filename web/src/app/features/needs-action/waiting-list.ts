import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { addDays, todayIn } from '../../shared/presentation/business-time';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { NeedsActionGroup } from './needs-action.models';
import { WaitingPartKey, totalOf, waitingParts } from './needs-action-presentation';

/** How many rows a part shows before "Show 3 more": a full screen of a phone, not a scroll through everything. */
const ROWS_SHOWN = 5;

/**
 * What waits on the signed-in person, in the order it wants attention. Each row says what to do, for which project and why now, and
 * leads to the record's own page, where the decision is made: nothing is approved or issued from here.
 */
@Component({
  selector: 'app-waiting-list',
  imports: [RouterLink, Icon, StatusChip, EmptyState, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="waiting-title">
      <div class="panel__head">
        <h2 class="panel__title" id="waiting-title">Waiting for you</h2>
        @if (total() > 0) {
          <span class="text-muted">{{ total() === 1 ? '1 thing' : total() + ' things' }}</span>
        }
      </div>
      @if (groups() === null) {
        <div class="panel__body">
          <app-skeleton variant="card" [lines]="3" label="Loading what waits for you" />
        </div>
      } @else {
        @for (part of parts(); track part.key) {
          <h3 class="rows__group">{{ part.name }}</h3>
          <ul class="rows">
            @for (row of part.shown; track row.key) {
              <li>
                <a class="list-row" [routerLink]="row.link" [queryParams]="row.queryParams">
                  <span class="list-row__icon"><app-icon [name]="row.icon" [size]="20" /></span>
                  <span class="list-row__text">
                    <span class="list-row__title">{{ row.title }}</span>
                    <span class="list-row__sub">{{ row.about }}</span>
                  </span>
                  <span class="list-row__tag">
                    @if (row.amount) {
                      <span class="money">{{ row.amount }}</span>
                    }
                    @if (row.urgent; as chip) {
                      <app-status-chip [label]="chip.label" [tone]="chip.tone" [icon]="chip.icon" />
                    }
                  </span>
                  <span class="list-row__act">{{ row.act }}</span>
                </a>
              </li>
            }
          </ul>
          @if (part.hidden > 0) {
            <button type="button" class="rows__more" (click)="showAll(part.key)">
              Show {{ part.hidden }} more
            </button>
          } @else {
            @for (more of part.more; track more.text) {
              <p class="rows__note">
                @if (more.link; as link) {
                  <a [routerLink]="link" [queryParams]="more.queryParams">{{ more.text }}</a>
                } @else {
                  {{ more.text }}
                }
              </p>
            }
          }
        } @empty {
          <app-empty-state
            icon="check-circle"
            title="Nothing is waiting for you"
            message="Work that needs you shows here as it comes in."
          />
        }
      }
    </section>
  `,
})
export class WaitingList {
  private readonly session = inject(SessionState);

  /** The person's groups as the server sent them; null while they load. */
  readonly groups = input.required<readonly NeedsActionGroup[] | null>();

  private readonly opened = signal<ReadonlySet<WaitingPartKey>>(new Set());

  protected readonly total = computed(() => totalOf(this.groups() ?? []));

  protected readonly parts = computed(() => {
    const today = todayIn(this.session.timeZoneId());
    return waitingParts(this.groups() ?? [], {
      can: (permission) => this.session.can(permission),
      currencyCode: this.session.currencyCode(),
      tomorrow: addDays(today, 1) ?? today,
    }).map((part) => {
      // One row more is shown rather than hidden behind a button of the same height.
      const shown =
        this.opened().has(part.key) || part.rows.length <= ROWS_SHOWN + 1
          ? part.rows
          : part.rows.slice(0, ROWS_SHOWN);
      return { ...part, shown, hidden: part.rows.length - shown.length };
    });
  });

  protected showAll(key: WaitingPartKey): void {
    this.opened.update((open) => new Set(open).add(key));
  }
}
