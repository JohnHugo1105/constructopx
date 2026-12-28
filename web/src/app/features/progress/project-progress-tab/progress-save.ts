import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatDate } from '../../../shared/presentation/business-time';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { Control } from '../../../shared/ui/form-field/control';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { ProgressState } from '../progress-state';

/** Saves every changed line together, on the day the person says it is true for, or puts them all back. */
@Component({
  selector: 'app-progress-save',
  imports: [ApiErrorAlert, Button, Control, FormField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.saveError(); as problem) {
      <app-api-error-alert
        [error]="problem"
        reloadLabel="Reload progress"
        (reload)="state.reload()"
      />
    }
    @for (message of state.formProblems(); track message) {
      <p class="problem" role="alert">{{ message }}</p>
    }
    <div class="row">
      <div class="says"><ng-content /></div>
      <button
        appButton
        variant="primary"
        type="button"
        [busy]="state.saving()"
        (click)="state.save()"
      >
        Save progress
      </button>
    </div>
    @if (dating()) {
      <app-form-field label="Progress as of">
        <input
          appControl
          type="date"
          [value]="state.asOfDate()"
          [max]="state.today()"
          (input)="dated($event)"
        />
      </app-form-field>
    }
    <div class="links">
      @if (!dating()) {
        <button type="button" class="text-link" (click)="picking.set(true)">
          {{ dayWords() }}
        </button>
      }
      <button type="button" class="text-link" (click)="state.discardAll()">Undo changes</button>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }
    .says {
      min-width: 0;
      line-height: 1.35;
    }
    .says:empty {
      display: none;
    }
    .row .btn {
      flex: 0 0 auto;
    }
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-5);
    }
    .problem {
      color: var(--color-danger);
    }
  `,
})
export class ProgressSave {
  protected readonly state = inject(ProgressState);

  protected readonly picking = signal(false);
  /** The date box shows once it is asked for, and while the date is another day or was refused. */
  protected readonly dating = computed(
    () =>
      this.picking() ||
      this.state.asOfDate() !== this.state.today() ||
      this.state.formProblems().length > 0,
  );
  protected readonly dayWords = computed(() => `As of today, ${formatDate(this.state.today())}`);

  protected dated(event: Event): void {
    this.state.setDate((event.target as HTMLInputElement).value);
  }
}
