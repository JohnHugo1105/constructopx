import {
  ChangeDetectionStrategy,
  Component,
  Type,
  ViewContainerRef,
  effect,
  inject,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NavigationFailure } from './core/navigation/navigation-failure';
import { LeavePrompt } from './core/navigation/leave-prompt';

/**
 * The app root. The two questions that only appear sometimes ("Leave this page?" and "Can't load this page") are loaded the first
 * time one is needed, so they stay out of the first download.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<router-outlet />',
})
export class App {
  private readonly container = inject(ViewContainerRef);

  constructor() {
    const leave = inject(LeavePrompt);
    const failure = inject(NavigationFailure);
    let leaveHost = false;
    let failureHost = false;
    effect(() => {
      if (leave.open() && !leaveHost) {
        leaveHost = true;
        void this.mount(() =>
          import('./shared/ui/leave-prompt/leave-prompt-host').then((m) => m.LeavePromptHost),
        );
      }
    });
    effect(() => {
      if (failure.failedUrl() !== null && !failureHost) {
        failureHost = true;
        void this.mount(() =>
          import('./core/navigation/navigation-failure-notice').then((m) => m.NavigationFailureNotice),
        );
      }
    });
  }

  private async mount(load: () => Promise<Type<unknown>>): Promise<void> {
    this.container.createComponent(await load());
  }
}
