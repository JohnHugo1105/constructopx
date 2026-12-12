import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, firstValueFrom } from 'rxjs';
import { ApiError, asApiError } from '../../../core/api/api-error';
import { describeFormFailure } from '../../forms/form-failure';
import { injectFocusFirstInvalid } from '../../forms/server-errors';
import { ApiErrorAlert } from '../api-error-alert/api-error-alert';
import { Button } from '../button/button';
import { Dialog } from '../dialog/dialog';
import { Control } from '../form-field/control';
import { FormField } from '../form-field/form-field';

let nextFormId = 0;

/**
 * Asks why before a record is voided, removed, cancelled or discarded, then does it. Nothing is deleted: the reason stays on the
 * record. The page says what will happen in `message` (or in content placed inside the tag), names the result on the confirm
 * button, and hands in `perform`, the request to make with the trimmed reason.
 *
 * The dialog stays open with the typed reason when the server refuses, puts field messages under the field, shows anything else
 * above the form, and offers a reload when someone else changed the record first (`reloaded`).
 */
@Component({
  selector: 'app-reason-dialog',
  imports: [ReactiveFormsModule, Dialog, Button, FormField, Control, ApiErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog
      [hasChanges]="form.dirty"
      [title]="title()"
      [locked]="saving()"
      (closed)="dismissed.emit()"
    >
      <div class="stack">
        @if (message()) {
          <p>{{ message() }}</p>
        }
        <ng-content />

        @if (error(); as problem) {
          <app-api-error-alert
            [error]="problem"
            [extra]="extra()"
            [allowRetry]="problem.status === 409"
            [reloadLabel]="reloadLabel()"
            (reload)="reloaded.emit()"
          />
        }

        <form [id]="formId" class="form" [formGroup]="form" (ngSubmit)="submit()" #formElement>
          <app-form-field
            [label]="reasonLabel()"
            [control]="form.controls.reason"
            [requiredMessage]="requiredMessage()"
          >
            <textarea appControl formControlName="reason" rows="3" maxlength="300" data-autofocus></textarea>
          </app-form-field>
        </form>
      </div>

      <div dialogActions class="dialog-actions">
        <button appButton type="button" [attr.disabled]="saving() ? '' : null" (click)="cancel()">
          {{ keepLabel() }}
        </button>
        <button appButton variant="danger" type="submit" [attr.form]="formId" [busy]="saving()">
          {{ confirmLabel() }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class ReasonDialog<T = unknown> {
  readonly title = input.required<string>();
  /** What will happen, in plain words. Leave empty and place content inside the tag when it needs more than a sentence. */
  readonly message = input('');
  readonly reasonLabel = input('Why?');
  readonly requiredMessage = input('Say why, so the record explains itself later.');
  /** Names the result: "Void cost", "Remove budget line". */
  readonly confirmLabel = input.required<string>();
  /** The button that leaves things as they are: "Keep claim". */
  readonly keepLabel = input('Cancel');
  readonly reloadLabel = input('Reload');
  /** The request to make with the reason the person typed. */
  readonly perform = input.required<(reason: string) => Observable<T>>();

  /** The change went through, with what the server returned. */
  readonly done = output<T>();
  /** The dialog was dismissed without changing anything. */
  readonly dismissed = output<void>();
  /** The record changed under the person: the page should refetch it. */
  readonly reloaded = output<void>();

  private readonly dialog = viewChild.required(Dialog);
  private readonly formElement = viewChild<ElementRef<HTMLFormElement>>('formElement');
  private readonly focusInvalid = injectFocusFirstInvalid();

  protected readonly formId = `reason-form-${++nextFormId}`;
  protected readonly form = new FormGroup({
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(300)],
    }),
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly extra = signal<readonly string[]>([]);

  protected cancel(): void {
    this.dialog().dismiss();
  }

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    // A reason of only spaces counts as empty; what is sent is trimmed.
    const reason = this.form.controls.reason.value.trim();
    this.form.markAllAsTouched();
    if (reason === '') this.form.controls.reason.setErrors({ required: true });
    if (this.form.invalid) {
      this.focusInvalid(this.formElement()?.nativeElement);
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.extra.set([]);
    try {
      this.done.emit(await firstValueFrom(this.perform()(reason)));
    } catch (failure) {
      const outcome = describeFormFailure(this.form, asApiError(failure));
      this.error.set(outcome.alert);
      this.extra.set(outcome.extra);
      this.focusInvalid(this.formElement()?.nativeElement);
    } finally {
      this.saving.set(false);
    }
  }
}
