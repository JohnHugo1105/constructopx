import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { initialsOf } from '../../../shared/presentation/initials';
import { Icon } from '../../../shared/ui/icon/icon';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { AttendanceHours } from '../attendance-hours';
import { DraftRow, lineWords } from '../attendance-sheet';
import { AttendanceSheetState } from '../attendance-sheet-state';

/**
 * The crew posted on the day who have no hours yet, one short row each. A row says what will be recorded ("Full day") and opens when the
 * person asks to change it: a full day, half a day or not at all, then the exact hours. A row with a problem opens by itself.
 */
@Component({
  selector: 'app-crew-to-record',
  imports: [AttendanceHours, Icon, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="rows" [class.busy]="state.saving()">
      @for (item of lines(); track item.row.workerId) {
        <li class="person" [class.line--draft]="canChange()">
          <span class="face" aria-hidden="true">{{ item.initials }}</span>
          <span class="person__text">
            <span class="person__name">{{ item.row.name }}</span>
            <span class="person__sub">{{ item.row.employeeNumber }}</span>
          </span>
          @if (canChange()) {
            <span class="person__end">
              <app-status-chip
                [label]="item.words"
                [tone]="item.row.worked ? 'info' : 'neutral'"
                [icon]="item.row.worked ? 'clock' : 'minus-circle'"
              />
              <button
                type="button"
                class="text-link"
                [attr.aria-expanded]="item.open"
                [attr.aria-label]="(item.open ? 'Close ' : 'Change ') + item.row.name"
                (click)="toggle(item)"
              >
                {{ item.open ? 'Close' : 'Change' }}
              </button>
            </span>
          }
          @if (canChange() && item.open) {
            <div class="person__more hours">
              <div
                class="switch"
                role="group"
                [attr.aria-label]="'How long did ' + item.row.name + ' work?'"
              >
                <button
                  type="button"
                  class="switch__item"
                  [attr.aria-pressed]="item.row.worked && item.row.regular === state.hoursPerDay()"
                  (click)="
                    state.updateRow(item.row.workerId, {
                      worked: true,
                      regular: state.hoursPerDay(),
                    })
                  "
                >
                  Full day
                </button>
                <button
                  type="button"
                  class="switch__item"
                  [attr.aria-pressed]="
                    item.row.worked && item.row.regular === state.hoursPerDay() / 2
                  "
                  (click)="
                    state.updateRow(item.row.workerId, {
                      worked: true,
                      regular: state.hoursPerDay() / 2,
                    })
                  "
                >
                  Half day
                </button>
                <button
                  type="button"
                  class="switch__item"
                  [attr.aria-pressed]="!item.row.worked"
                  (click)="state.updateRow(item.row.workerId, { worked: false })"
                >
                  Did not work
                </button>
              </div>
              @if (item.row.worked) {
                <app-attendance-hours
                  [name]="item.row.name"
                  [hours]="item.row"
                  [problems]="item.problem"
                  [hoursPerDay]="state.hoursPerDay()"
                  [details]="item.details"
                  [disabled]="state.saving()"
                  (changed)="state.updateRow(item.row.workerId, $event)"
                />
                @if (!item.details) {
                  <button
                    type="button"
                    class="text-link"
                    [attr.aria-label]="'Add night hours or a remark for ' + item.row.name"
                    (click)="state.updateRow(item.row.workerId, { remarksOpen: true })"
                  >
                    Add night hours or a remark
                  </button>
                }
              }
              @if (item.problem?.worker; as message) {
                <p class="field__error" role="alert">
                  <app-icon name="error" [size]="16" /><span>{{ message }}</span>
                </p>
              }
            </div>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .busy {
      opacity: 0.7;
    }
    .hours {
      display: grid;
      gap: var(--space-3);
      justify-items: start;
      padding: 4px 0 8px;
    }
    .hours app-attendance-hours {
      width: 100%;
    }
    @media (min-width: 48rem) {
      .hours {
        padding-left: 54px;
      }
    }
  `,
})
export class CrewToRecord {
  protected readonly state = inject(AttendanceSheetState);

  /** The rows can be opened and changed. Otherwise they only say who is on the crew. */
  readonly canChange = input.required<boolean>();

  private readonly opened = signal<ReadonlySet<string>>(new Set());

  protected readonly lines = computed(() =>
    this.state.rows().map((row) => {
      const problem = this.state.problems().get(row.workerId);
      return {
        row,
        problem,
        initials: initialsOf(row.name),
        words: lineWords(row, this.state.hoursPerDay()),
        open: this.opened().has(row.workerId) || !!problem,
        details: row.remarksOpen || !!row.remarks || !!row.night,
      };
    }),
  );

  protected toggle(item: { readonly row: DraftRow; readonly open: boolean }): void {
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (item.open) next.delete(item.row.workerId);
      else next.add(item.row.workerId);
      return next;
    });
  }
}
