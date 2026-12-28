import { ChangeDetectionStrategy, Component, output } from '@angular/core';

/**
 * What a small panel beside the page's main content says when it could not load: that it couldn't, never that there is nothing. The rest
 * of the page still works, so it stays quiet.
 *
 *     <app-retry-line (retry)="resource.reload()" />
 */
@Component({
  selector: 'app-retry-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="text-muted">This couldn't be loaded.</span>
    <button type="button" class="text-link" (click)="retry.emit()">Try again</button>
  `,
  host: { role: 'status' },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-3);
      align-items: center;
    }
  `,
})
export class RetryLine {
  readonly retry = output<void>();
}
