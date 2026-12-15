import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Permission } from '../session/permissions';
import { SessionState } from '../session/session-state';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';

@Component({
  selector: 'app-not-allowed-page',
  imports: [PageHeader, EmptyState, Button, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Not allowed" />
    <app-empty-state icon="lock" title="You don't have access to this page" [message]="message()">
      <a appButton variant="primary" routerLink="/projects">Go to projects</a>
      @if (managesPlan()) {
        <a appButton routerLink="/admin/subscription">See the company subscription</a>
      }
    </app-empty-state>
  `,
})
export class NotAllowedPage {
  /** Only the people who may change the company's subscription are sent to it; everyone else is told whom to ask. */
  protected readonly managesPlan = inject(SessionState).permit(Permission.settingsManage);

  /** A page is refused for one of two reasons the person can act on: their role, or a feature the company has not added. */
  protected message(): string {
    return this.managesPlan()
      ? "Your role or your company's subscription does not include it. You can add a feature on the subscription page."
      : "Your role or your company's subscription does not include it. If you need it, ask an administrator.";
  }
}
