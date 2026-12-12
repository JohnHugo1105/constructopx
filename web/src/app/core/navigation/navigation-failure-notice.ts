import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Alert } from '../../shared/ui/alert/alert';
import { Button } from '../../shared/ui/button/button';
import { NavigationFailure } from './navigation-failure';

/** "Can't load this page" with a Try again button, shown when the router could not open a page. One instance, in the app root. */
@Component({
  selector: 'app-navigation-failure-notice',
  imports: [Alert, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failure.failedUrl()) {
      <div class="notice">
        <app-alert tone="danger" title="Can't load this page">
          Check your connection and try again.
          <div alertActions>
            <button appButton variant="primary" type="button" (click)="failure.retry()">Try again</button>
            <button appButton type="button" (click)="failure.dismiss()">Close</button>
          </div>
        </app-alert>
      </div>
    }
  `,
  styles: `
    .notice {
      position: fixed;
      inset-inline: var(--space-3);
      top: var(--space-3);
      z-index: 60;
      max-width: 36rem;
      margin-inline: auto;
    }
  `,
})
export class NavigationFailureNotice {
  protected readonly failure = inject(NavigationFailure);
}
