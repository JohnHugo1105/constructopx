import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, from, of, switchMap } from 'rxjs';

/** What the browser says about the connection, where it says anything (not every browser does). */
interface ConnectionInfo {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

/** True unless the person asked to save data or the connection is very slow. */
export function connectionAllowsPreload(connection: ConnectionInfo | undefined): boolean {
  if (!connection) return true;
  if (connection.saveData) return false;
  return connection.effectiveType !== 'slow-2g' && connection.effectiveType !== '2g';
}

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    const idle = (window as { requestIdleCallback?: (callback: () => void) => number }).requestIdleCallback;
    if (idle) idle(() => resolve());
    else setTimeout(resolve, 1500);
  });
}

/**
 * Loads each lazy feature's routes in the background once the first page has been drawn and the browser is idle, so moving
 * between features does not wait for a download. It does not load while data saving is on or the connection is very slow, and
 * only loads feature route files (not every page), so it stays small.
 */
@Injectable({ providedIn: 'root' })
export class PreloadAfterRender implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (!route.loadChildren) return of(null);
    const connection = (navigator as { connection?: ConnectionInfo }).connection;
    if (!connectionAllowsPreload(connection)) return of(null);
    return from(whenIdle()).pipe(switchMap(() => load()));
  }
}
