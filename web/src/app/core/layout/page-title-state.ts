import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { SessionState } from '../session/session-state';

/** The way back from a page one level down: "All orders" to the list of orders. */
export interface PageBack {
  readonly label: string;
  readonly link: string | readonly unknown[];
}

/**
 * The title of the page being shown, and the way back from it. The page's own heading and the phone's top bar display them, and the
 * title names the browser tab ("Projects - Acme Builders"). A page sets both by rendering `<app-page-header title="...">`; nothing
 * else needs to touch them.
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
  private readonly currentBack = signal<PageBack | null>(null);
  private owner: object | null = null;

  /** Where the phone's top bar leads back to, or null on a page of the menu itself. */
  readonly back = this.currentBack.asReadonly();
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
  set(owner: object, title: string, back: PageBack | null = null): void {
    this.owner = owner;
    this.current.set(title);
    this.currentBack.set(back);
  }

  release(owner: object): void {
    if (this.owner !== owner) return;
    this.owner = null;
    this.current.set('');
    this.currentBack.set(null);
  }
}
