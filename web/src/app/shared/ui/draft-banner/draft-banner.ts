import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { formatDateTime } from '../../presentation/business-time';
import { inject } from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { Alert } from '../alert/alert';
import { Button } from '../button/button';

/**
 * "Restore what you typed on 3 Dec 2026, 2:15 pm?" with Restore and Discard, for a screen that found a draft of an earlier visit
 * (see DraftKeeper). Shows nothing without a saved time.
 */
@Component({
  selector: 'app-draft-banner',
  imports: [Alert, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (when(); as text) {
      <app-alert tone="info" title="You have unsaved work from an earlier visit">
        Restore what you typed on {{ text }}, or start again.
        <div alertActions>
          <button appButton type="button" variant="primary" (click)="restore.emit()">Restore what you typed</button>
          <button appButton type="button" (click)="discard.emit()">Discard</button>
        </div>
      </app-alert>
    }
  `,
})
export class DraftBanner {
  /** When the draft was saved (ISO 8601); empty hides the banner. */
  readonly savedAt = input<string | null>(null);

  readonly restore = output<void>();
  readonly discard = output<void>();

  private readonly session = inject(SessionState);
  protected readonly when = computed(() => {
    const saved = this.savedAt();
    return saved ? formatDateTime(saved, this.session.timeZoneId()) : '';
  });
}
