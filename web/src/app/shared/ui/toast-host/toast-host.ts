import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Toast, ToastService } from '../../../core/notifications/toast-service';
import { Icon, IconName } from '../icon/icon';

const ICONS: Record<string, IconName> = { success: 'check-circle', info: 'info', error: 'error' };

/**
 * Shows the toasts: a dark strip above the bottom bar on a phone, at the bottom right on a wider screen. The region is always present
 * so screen readers announce each one.
 */
@Component({
  selector: 'app-toast-host',
  imports: [Icon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-region">
      <!-- Confirmations are announced politely; an error is announced at once, because the person needs to act on it. -->
      <div class="toast-group" role="status" aria-live="polite" aria-atomic="false">
        @for (toast of confirmations(); track toast.id) {
          <ng-container [ngTemplateOutlet]="strip" [ngTemplateOutletContext]="{ $implicit: toast }" />
        }
      </div>
      <div class="toast-group" role="alert" aria-live="assertive" aria-atomic="false">
        @for (toast of errors(); track toast.id) {
          <ng-container [ngTemplateOutlet]="strip" [ngTemplateOutletContext]="{ $implicit: toast }" />
        }
      </div>
    </div>
    <ng-template #strip let-toast>
      <div [class]="'toast toast--' + toast.tone">
        <app-icon [name]="iconFor(toast.tone)" />
        <p class="toast__message">{{ toast.message }}</p>
        <button class="toast__close" type="button" aria-label="Dismiss message" (click)="toasts.dismiss(toast.id)">
          <app-icon name="close" [size]="18" />
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    .toast-region {
      position: fixed;
      right: var(--space-3);
      bottom: calc(var(--bottom-chrome) + var(--space-3));
      left: var(--space-3);
      z-index: 60;
      display: grid;
      gap: 0;
      justify-items: center;
      pointer-events: none;
    }
    .toast-group {
      display: grid;
      gap: var(--space-2);
      justify-items: inherit;
      width: 100%;
    }
    .toast {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      width: min(100%, 30rem);
      margin-top: var(--space-2);
      padding: 8px 6px 8px 16px;
      border: 1px solid var(--toast-border);
      border-radius: 10px;
      background: var(--toast-bg);
      color: var(--toast-text);
      box-shadow: var(--shadow-3);
      pointer-events: auto;
      animation: toast-in var(--duration-base) ease-out;
    }
    .toast > app-icon {
      color: var(--toast-muted);
    }
    .toast--success > app-icon {
      color: var(--toast-success);
    }
    .toast--error > app-icon {
      color: var(--toast-danger);
    }
    .toast__message {
      flex: 1 1 auto;
      min-width: 0;
      font-weight: 500;
    }
    .toast__close {
      display: grid;
      flex: none;
      place-items: center;
      width: var(--touch-target);
      height: var(--touch-target);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--toast-muted);
      cursor: pointer;
    }
    .toast__close:hover {
      background: var(--toast-raise);
      color: var(--toast-text);
    }
    .toast__close:focus-visible {
      outline-color: var(--toast-text);
      outline-offset: -3px;
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
    @media (min-width: 48rem) {
      .toast-region {
        right: var(--page-gutter);
        bottom: var(--space-6);
        left: calc(var(--rail-width) + var(--page-gutter));
        justify-items: end;
      }
    }
  `,
})
export class ToastHost {
  protected readonly toasts = inject(ToastService);
  protected readonly confirmations = computed<readonly Toast[]>(() =>
    this.toasts.toasts().filter((toast) => toast.tone !== 'error'),
  );
  protected readonly errors = computed<readonly Toast[]>(() =>
    this.toasts.toasts().filter((toast) => toast.tone === 'error'),
  );

  protected iconFor(tone: string): IconName {
    return ICONS[tone] ?? 'info';
  }
}
