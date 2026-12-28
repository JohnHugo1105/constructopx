import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageTitleState } from '../../../core/layout/page-title-state';
import { SectionState } from '../../../core/layout/section-state';
import { Icon } from '../icon/icon';
import { TabNav } from '../tab-nav/tab-nav';
import { Viewport } from '../viewport/viewport';

/**
 * The top of a page: its heading with the page's one main action beside it, projected as content.
 *
 *     <app-page-header title="Projects">
 *       <a appButton variant="primary" routerLink="/projects/new">New project</a>
 *     </app-page-header>
 *
 * On a phone the bar at the top of the screen carries the heading and the way back, so only the action stays here. A list page that
 * shares its section of the menu with others is headed by the section's name, with the section's tabs under it (Money: Orders,
 * Subcontracts, Client bills); `title` then names the browser tab.
 *
 * Use it once per page, never inside a tab: a tab belongs to its page and keeps the page's title.
 */
@Component({
  selector: 'app-page-header',
  imports: [RouterLink, Icon, TabNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (viewport.isTablet() && backLabel() && backLink()) {
      <a class="page-header__back" [routerLink]="backLink()">
        <app-icon name="arrow-left" [size]="18" />
        {{ backLabel() }}
      </a>
    }
    <div class="page-header" [class.page-header--quiet]="quiet()">
      @if (viewport.isTablet()) {
        <h1 class="page-header__title" [class.visually-hidden]="quiet()">
          {{ section.heading() }}
        </h1>
      }
      <div class="page-header__actions"><ng-content /></div>
      @if (description()) {
        <div class="page-header__about">
          <p class="page-header__description">{{ description() }}</p>
        </div>
      }
    </div>
    @if (section.tabs(); as links) {
      <app-tab-nav class="page-header__tabs" [label]="links.label" [tabs]="links.tabs" />
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: var(--space-4);
    }
    /* Nothing to show on a phone: no action, no line of description and no tabs. */
    :host:not(
      :has(
        .page-header__title:not(.visually-hidden),
        .page-header__description,
        .page-header__tabs,
        .page-header__actions:not(:empty)
      )
    ) {
      margin: 0;
    }
    .page-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-2) var(--space-4);
    }
    .page-header__title {
      flex: 1 1 16rem;
      min-width: 0;
      font-size: var(--text-2xl);
      line-height: 1.2;
      letter-spacing: -0.018em;
      overflow-wrap: anywhere;
    }
    .page-header__back {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: var(--touch-target);
      color: var(--color-brand-text);
      font-weight: 600;
      text-decoration: none;
    }
    .page-header__back:hover {
      text-decoration: underline;
    }
    /* On a phone the line about the page comes first, beside the action when both fit. */
    .page-header__about {
      flex: 1 1 auto;
      order: -1;
      min-width: 0;
    }
    .page-header__description {
      max-width: 72ch;
      color: var(--color-text-muted);
    }
    .page-header__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .page-header__actions:empty {
      display: none;
    }
    .page-header__tabs {
      margin-top: var(--space-2);
    }
    @media (min-width: 48rem) {
      :host {
        margin-bottom: 20px;
      }
      .page-header:not(.page-header--quiet) {
        min-height: var(--touch-target);
        row-gap: 4px;
      }
      .page-header__about {
        flex: 1 0 100%;
        order: 0;
      }
      .page-header__tabs {
        margin-top: var(--space-3);
      }
    }
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly description = input('');
  /** A way back, for pages one level down: `backLabel="All projects" [backLink]="['/projects']"`. */
  readonly backLabel = input('');
  readonly backLink = input<string | readonly unknown[] | null>(null);
  /** The heading is only for assistive technology: the page opens with a panel whose first line says it all. */
  readonly quiet = input(false);

  protected readonly viewport = inject(Viewport);
  protected readonly section = inject(SectionState);

  constructor() {
    const state = inject(PageTitleState);
    effect(() => {
      const link = this.backLink();
      state.set(
        this,
        this.title(),
        link && this.backLabel() ? { label: this.backLabel(), link } : null,
      );
    });
    inject(DestroyRef).onDestroy(() => state.release(this));
  }
}
