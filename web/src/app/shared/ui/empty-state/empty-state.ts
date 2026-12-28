import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon, IconName } from '../icon/icon';

/**
 * What a list or panel shows when there is nothing in it yet: say what is missing and put the next step in a button below
 * (project it as content). "This project has no budget yet. Add your first budget line to start tracking cost."
 */
@Component({
  selector: 'app-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty">
      <span class="empty__icon"><app-icon [name]="icon()" [size]="22" /></span>
      <h2 class="empty__title">{{ title() }}</h2>
      @if (message()) {
        <p class="empty__message">{{ message() }}</p>
      }
      <div class="empty__actions"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .empty {
      display: grid;
      justify-items: start;
      gap: 6px;
      padding: 22px 16px;
      border: var(--empty-border, 1px solid var(--color-border));
      border-radius: var(--radius-lg);
      background: var(--color-surface);
    }
    .empty__icon {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      margin-bottom: 6px;
      border-radius: 10px;
      background: var(--color-surface-2);
      color: var(--color-text-muted);
    }
    .empty__title {
      font-size: var(--text-lg);
    }
    .empty__message {
      max-width: 60ch;
      color: var(--color-text-muted);
    }
    .empty__actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 10px;
    }
    .empty__actions:empty {
      display: none;
    }
    @media (min-width: 48rem) {
      .empty {
        padding: 28px;
      }
    }
  `,
})
export class EmptyState {
  readonly title = input.required<string>();
  readonly message = input('');
  readonly icon = input<IconName>('info');
}
