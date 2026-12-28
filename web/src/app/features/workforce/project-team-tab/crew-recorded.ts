import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { initialsOf } from '../../../shared/presentation/initials';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { AttendanceHours } from '../attendance-hours';
import { dayTypeChip, hoursWords } from '../attendance-sheet';
import { AttendanceSheetState } from '../attendance-sheet-state';
import { AttendanceEntry } from '../workforce.models';

/**
 * The hours already saved for the day, one row for each worker. A row opens to change its hours or to void it; hours in a payroll run
 * are locked, and say so.
 */
@Component({
  selector: 'app-crew-recorded',
  imports: [ApiErrorAlert, AttendanceHours, Button, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="rows">
      @for (item of lines(); track item.entry.id) {
        <li class="person line--saved">
          <span class="face" aria-hidden="true">{{ item.initials }}</span>
          <span class="person__text">
            <span class="person__name">{{ item.entry.workerName }}</span>
            <span class="person__sub">{{ item.about }}</span>
          </span>
          <span class="person__end">
            @if (item.day; as day) {
              <app-status-chip [label]="day.label" [tone]="day.tone" [icon]="day.icon" />
            }
            @if (item.entry.isLocked) {
              <app-status-chip label="In a payroll run" tone="neutral" icon="lock" />
            }
            <b class="worked">{{ item.hours }}</b>
            @if (item.editable && !item.editing) {
              <button
                type="button"
                class="text-link"
                [attr.aria-label]="'Change the hours of ' + item.entry.workerName"
                (click)="state.startEdit(item.entry)"
              >
                Change
              </button>
            }
          </span>
          @if (item.editing; as edit) {
            <div class="person__more hours">
              <app-attendance-hours
                [name]="item.entry.workerName"
                [hours]="edit"
                [problems]="edit.problems"
                [hoursPerDay]="state.hoursPerDay()"
                [details]="true"
                [disabled]="edit.saving"
                (changed)="state.updateEdit($event)"
              />
              @if (edit.error; as problem) {
                <app-api-error-alert
                  [error]="problem"
                  reloadLabel="Reload the day"
                  (reload)="state.cancelEdit(); state.reload()"
                />
              }
              <div class="cluster">
                <button
                  appButton
                  variant="primary"
                  type="button"
                  [busy]="edit.saving"
                  (click)="save.emit()"
                >
                  Save hours
                </button>
                <button
                  appButton
                  type="button"
                  [attr.disabled]="edit.saving ? '' : null"
                  (click)="state.cancelEdit()"
                >
                  Cancel
                </button>
                <button
                  appButton
                  variant="ghost"
                  type="button"
                  [attr.disabled]="edit.saving ? '' : null"
                  (click)="remove.emit(item.entry)"
                >
                  Void this entry
                </button>
              </div>
            </div>
          }
        </li>
      }
    </ul>
    @if (anyLocked()) {
      <p class="rows__note">
        Hours in a payroll run can't be changed. Void the payroll run first to change them.
      </p>
    }
  `,
  styles: `
    .worked {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
    .hours {
      display: grid;
      gap: var(--space-3);
      padding: 4px 0 8px;
    }
    @media (min-width: 48rem) {
      .hours {
        padding-left: 54px;
      }
    }
  `,
})
export class CrewRecorded {
  protected readonly state = inject(AttendanceSheetState);

  readonly canChange = input.required<boolean>();

  /** The person asked to save the hours being changed. */
  readonly save = output<void>();
  /** The person asked to void an entry. */
  readonly remove = output<AttendanceEntry>();

  /** The saved entries, each with its words worked out so the template only prints them. */
  protected readonly lines = computed(() =>
    (this.state.sheet()?.entries ?? []).map((entry) => {
      const editing = this.state.editing();
      return {
        entry,
        initials: initialsOf(entry.workerName),
        about: [
          entry.employeeNumber,
          entry.subProjectName,
          entry.source === 'TimeClock' ? 'from the time clock' : null,
          entry.remarks,
        ]
          .filter(Boolean)
          .join(', '),
        hours: hoursWords(entry.regularHours, entry.overtimeHours, entry.nightHours),
        editable: this.canChange() && !entry.isLocked,
        editing: editing?.entry.id === entry.id ? editing : null,
        // A rest day or holiday for this worker, as the server decided it; nothing on an ordinary day.
        day: dayTypeChip(entry.dayType),
      };
    }),
  );
  protected readonly anyLocked = computed(() => this.lines().some((item) => item.entry.isLocked));
}
