import { Injectable, inject, signal } from '@angular/core';
import { NavigationError, Router } from '@angular/router';
import { isStaleReleaseError, reloadForNewRelease } from '../pwa/stale-release-reload';

/**
 * What the router does when a page cannot be opened (the connection dropped while its file was loading, or the app was updated
 * since this tab loaded). An old copy reloads once; anything else shows "Can't load this page" with a way to try again, instead
 * of leaving a blank screen.
 */
@Injectable({ providedIn: 'root' })
export class NavigationFailure {
  private readonly router = inject(Router);

  /** The address that failed to open, while the notice shows. */
  readonly failedUrl = signal<string | null>(null);

  handle(error: NavigationError): void {
    if (isStaleReleaseError(error.error) && reloadForNewRelease()) return;
    this.failedUrl.set(error.url);
  }

  dismiss(): void {
    this.failedUrl.set(null);
  }

  /** Opens the page again. */
  async retry(): Promise<void> {
    const url = this.failedUrl();
    this.failedUrl.set(null);
    // A failed retry goes through the same router handler and shows this notice again.
    if (url) await this.router.navigateByUrl(url).catch(() => false);
  }
}
