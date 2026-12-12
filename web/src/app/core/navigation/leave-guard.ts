import { inject } from '@angular/core';
import { CanDeactivateFn, Params, Router } from '@angular/router';
import { SIGN_IN_URL } from '../session/auth-guards';

const sessionEnded = Symbol('session ended');

/** The guard allowance belongs only to this sign-in navigation, including if it is interrupted. */
export function navigateAfterSessionEnded(router: Router, queryParams: Params): Promise<boolean> {
  // The router's error handler owns the recovery notice if the sign-in route could not load.
  return router.navigate([SIGN_IN_URL], { queryParams, replaceUrl: true, info: sessionEnded }).catch(() => false);
}

/**
 * A screen that holds work the person has typed but not saved. Before the router leaves it (a link, the bottom bar, Back), it
 * asks the screen, which answers true to leave now, false to stay, or a promise while the person is asked.
 */
export interface LeavesWithCare {
  canLeave(): boolean | Promise<boolean>;
}

/** Put on a route as `canDeactivate: [leaveGuard]`. Saving successfully never asks: the screen answers true once nothing is unsaved. */
export const leaveGuard: CanDeactivateFn<LeavesWithCare | null> = (component) =>
  !component || inject(Router).currentNavigation()?.extras.info === sessionEnded || component.canLeave();
