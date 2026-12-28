import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { pathOf } from '../navigation/address';
import { SessionState } from '../session/session-state';
import { NAV_SECTIONS, sectionTabsAt, visibleSections } from './navigation';
import { PageTitleState } from './page-title-state';

/**
 * Where the person is in the menu, worked out once from the address and what they may use: the frame marks the current entry with it,
 * and a list page shows its section's name and tabs with it (Money: Orders, Subcontracts, Client bills).
 */
@Injectable({ providedIn: 'root' })
export class SectionState {
  private readonly session = inject(SessionState);
  private readonly page = inject(PageTitleState);
  private readonly router = inject(Router);
  private readonly address = signal(pathOf(this.router.url));

  /** The open page's address, without its query. */
  readonly path = this.address.asReadonly();

  /** The menu as this person sees it. */
  readonly sections = computed(() =>
    visibleSections(NAV_SECTIONS, (permission) => this.session.can(permission)),
  );

  /** The section name and tabs to show on the open list page, or null on every other page. */
  readonly tabs = computed(() => sectionTabsAt(this.sections(), this.address()));

  /** The heading of the open page: the section's name where its tabs show, the page's own title everywhere else. */
  readonly heading = computed(() => this.tabs()?.label ?? this.page.title());

  constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) this.address.set(pathOf(event.urlAfterRedirects));
    });
  }
}
