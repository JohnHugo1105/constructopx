import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { SessionState } from '../session/session-state';

/**
 * The title of the page being shown. The shell header displays it, and it becomes the browser tab title ("Projects - Acme
 * Builders"). A page sets it by rendering `<app-page-header title="...">`; nothing else needs to touch it.
 *
 * Until the page has drawn its own header (a lazy page is still loading, or the header names a record that has not arrived), the
 * `title` on the route stands in for it, so the heading and the tab name the page instead of the company.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleState {
  private readonly browserTitle = inject(Title);
  private readonly session = inject(SessionState);
  private readonly current = signal('');
  private readonly routeTitle = signal('');
  private owner: object | null = null;

  readonly title = computed(() => this.current() || this.routeTitle());

  constructor() {
    effect(() => {
      const page = this.title();
      const company = this.session.organizationName();
      this.browserTitle.setTitle(
        [page, company || 'ConstructOPX'].filter(Boolean).join(' - '),
      );
    });
  }

  /** The `title` of the route that just opened (empty when it has none). */
  setRouteTitle(title: string): void {
    this.routeTitle.set(title);
  }

  /** The most recent page header wins. `owner` lets that header (and only that one) clear it again when it goes away. */
  set(owner: object, title: string): void {
    this.owner = owner;
    this.current.set(title);
  }

  release(owner: object): void {
    if (this.owner !== owner) return;
    this.owner = null;
    this.current.set('');
  }
}
