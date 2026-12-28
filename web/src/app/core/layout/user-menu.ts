import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { initialsOf } from '../../shared/presentation/initials';
import { Icon } from '../../shared/ui/icon/icon';
import { Menu } from '../../shared/ui/menu/menu';
import { navigateAfterSessionEnded } from '../navigation/leave-guard';
import { LeavePrompt } from '../navigation/leave-prompt';
import { ToastService } from '../notifications/toast-service';
import { SessionState } from '../session/session-state';
import type { NavEntry } from './navigation';

/**
 * Who is signed in, with their roles and the two things they can do about it: change their password, or sign out. In the side rail it
 * is a card with the person's name; in a phone's top bar it is their initials, and it also lists the places the bottom bar has no room for.
 */
@Component({
  selector: 'app-user-menu',
  imports: [Menu, Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-menu
      [align]="card() ? 'start' : 'end'"
      [variant]="card() ? 'secondary' : 'ghost'"
      [block]="card()"
      [iconOnly]="!card()"
      [ariaLabel]="
        places().length > 0 ? 'Account and other pages' : session.displayName() + ', account menu'
      "
    >
      <span menuTrigger class="who">
        <span class="avatar" aria-hidden="true">{{ initials() }}</span>
        @if (card()) {
          <span class="who__text">
            <span class="who__name">{{ session.displayName() }}</span>
            <span class="who__role">{{ session.roleLabels().join(', ') }}</span>
          </span>
        }
      </span>
      <div class="menu__header">
        <p class="menu__title">{{ session.displayName() }}</p>
        <p class="menu__meta">{{ session.roleLabels().join(', ') }}</p>
        <p class="menu__meta">{{ session.organizationName() }}</p>
      </div>
      @for (place of places(); track place.key) {
        <a class="menu__item" [routerLink]="place.link">
          <app-icon [name]="place.icon" [size]="18" />
          {{ place.label }}
        </a>
      }
      @if (places().length > 0) {
        <hr class="menu__rule" />
      }
      @if (!minimal()) {
        <a class="menu__item" routerLink="/change-password">
          <app-icon name="lock" [size]="18" />
          Change password
        </a>
      }
      <button
        type="button"
        class="menu__item"
        [attr.aria-busy]="signingOut() ? 'true' : null"
        (click)="signOut()"
      >
        <app-icon name="logout" [size]="18" />
        Sign out
      </button>
    </app-menu>
  `,
  styles: `
    :host {
      display: block;
    }
    .who {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: 10px;
      min-width: 0;
      min-height: 40px;
      font-weight: 400;
      line-height: 1.3;
      text-align: left;
    }
    .avatar {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--color-brand-soft);
      color: var(--color-brand-text);
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .who__text {
      min-width: 0;
    }
    .who__name,
    .who__role {
      display: block;
      overflow-wrap: anywhere;
    }
    .who__name {
      font-weight: 600;
    }
    .who__role {
      color: var(--color-text-muted);
      font-size: var(--text-xs);
    }
  `,
})
export class UserMenu {
  protected readonly session = inject(SessionState);
  private readonly router = inject(Router);
  private readonly leave = inject(LeavePrompt);
  private readonly toast = inject(ToastService);

  /** While true only "Sign out" is offered: the person must choose a new password first. */
  readonly minimal = input(false);
  /** Shows the person's name and role beside their initials. */
  readonly card = input(false);
  /** The places that have no button of their own on this screen, so every one of them can still be reached. */
  readonly places = input<readonly NavEntry[]>([]);

  protected readonly signingOut = signal(false);

  protected readonly initials = computed(() => initialsOf(this.session.displayName()));

  protected async signOut(): Promise<void> {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    try {
      if (!(await this.leave.confirmSignOut())) return;
      try {
        await this.session.signOut();
      } catch {
        this.toast.error("We couldn't sign you out. Check your connection and try again.");
        return;
      }
      this.leave.answer(false);
      await navigateAfterSessionEnded(this.router, { reason: 'signed-out' });
    } finally {
      this.signingOut.set(false);
    }
  }
}
