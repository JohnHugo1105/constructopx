import { CanDeactivateFn } from '@angular/router';

/**
 * A screen that holds work the person has typed but not saved. Before the router leaves it (a link, the bottom bar, Back), it
 * asks the screen, which answers true to leave now, false to stay, or a promise while the person is asked.
 */
export interface LeavesWithCare {
  canLeave(): boolean | Promise<boolean>;
}

/** Put on a route as `canDeactivate: [leaveGuard]`. Saving successfully never asks: the screen answers true once nothing is unsaved. */
export const leaveGuard: CanDeactivateFn<LeavesWithCare> = (component) => component.canLeave();
