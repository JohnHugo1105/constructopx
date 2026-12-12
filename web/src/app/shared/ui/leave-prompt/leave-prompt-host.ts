import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { LeavePrompt } from '../../../core/navigation/leave-prompt';
import { Button } from '../button/button';
import { Dialog } from '../dialog/dialog';

/**
 * Shows the "Leave this page?" question for any screen with unsaved work (see `protectUnsavedWork`). One instance, in the app root.
 * Staying is the first and focused answer; Escape, a tap outside and "Stay on this page" all keep the person where they are.
 */
@Component({
  selector: 'app-leave-prompt-host',
  imports: [Dialog, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (prompt.open()) {
      <app-dialog title="Leave this page?" (closed)="prompt.answer(false)">
        <p>What you typed here has not been saved. If you leave now, it will be lost.</p>
        <div dialogActions class="dialog-actions">
          <button appButton type="button" data-autofocus (click)="stay()">Stay on this page</button>
          <button appButton variant="danger" type="button" (click)="prompt.answer(true)">
            Leave without saving
          </button>
        </div>
      </app-dialog>
    }
  `,
})
export class LeavePromptHost {
  protected readonly prompt = inject(LeavePrompt);
  private readonly dialog = viewChild(Dialog);

  protected stay(): void {
    this.dialog()?.dismiss();
  }
}
