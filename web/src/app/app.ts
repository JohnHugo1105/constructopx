import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NavigationFailureNotice } from './core/navigation/navigation-failure-notice';
import { LeavePromptHost } from './shared/ui/leave-prompt/leave-prompt-host';

/** The navigation dialog and recovery notice must also be available offline. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, LeavePromptHost, NavigationFailureNotice],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <router-outlet />
    <app-leave-prompt-host />
    <app-navigation-failure-notice />
  `,
})
export class App {}
