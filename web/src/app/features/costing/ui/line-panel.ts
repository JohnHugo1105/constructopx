import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from '../../../shared/ui/button/button';
import { Dialog } from '../../../shared/ui/dialog/dialog';

/** One line of the panel. The last amount of a sum is marked `total`. */
export interface LineFact {
  readonly label: string;
  readonly value: string;
  readonly total?: boolean;
}

/**
 * Everything on record about one budget line or cost, opened from its row: the row itself keeps to what it is and how much. What can be
 * done with it is at the bottom, for the people who may.
 */
@Component({
  selector: 'app-line-panel',
  imports: [Button, Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog
      variant="panel"
      [title]="title()"
      [subtitle]="subtitle()"
      (closed)="dismissed.emit()"
    >
      <dl class="sum-list">
        @for (fact of facts(); track fact.label) {
          <div [class.sum-list__total]="fact.total">
            <dt>{{ fact.label }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        }
      </dl>
      @if (note()) {
        <p class="note">{{ note() }}</p>
      }
      @if (canEdit() || canVoid()) {
        <div dialogActions class="dialog-actions">
          @if (canEdit()) {
            <button appButton variant="primary" type="button" (click)="edit.emit()">
              Edit {{ noun() }}
            </button>
          }
          @if (canVoid()) {
            <button appButton type="button" (click)="voided.emit()">Void {{ noun() }}</button>
          }
        </div>
      }
    </app-dialog>
  `,
  styles: `
    .sum-list {
      margin-top: -10px;
    }
    .note {
      margin-top: var(--space-3);
      color: var(--color-text-muted);
    }
  `,
})
export class LinePanel {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly facts = input.required<readonly LineFact[]>();
  /** Why it cannot be changed here ("Made by payroll: correct it in Payroll"), or why it was voided. */
  readonly note = input('');
  /** "budget line" or "cost", for the two buttons. */
  readonly noun = input.required<string>();
  readonly canEdit = input(false);
  readonly canVoid = input(false);

  readonly edit = output<void>();
  readonly voided = output<void>();
  readonly dismissed = output<void>();
}
