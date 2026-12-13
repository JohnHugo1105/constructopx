import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Menu } from '../menu/menu';

export interface TabLink {
  readonly label: string;
  /** An absolute link such as `['/projects', id, 'budget']`. */
  readonly link: readonly unknown[];
  /** Active only on exactly this link (use for the first tab, whose link is a prefix of the others). */
  readonly exact?: boolean;
}

/** Where a tab sits inside the scrolling row: its left edge and its width, in pixels from the row's start. */
export interface TabBox {
  readonly left: number;
  readonly width: number;
}

/**
 * The tabs the row cannot show in full at its current scroll position: partly or wholly outside the visible stretch. They are the
 * ones the "More tabs" menu lists, so every tab stays one tap away even when the row scrolls.
 */
export function tabsOutOfView(
  boxes: readonly TabBox[],
  scrollLeft: number,
  visibleWidth: number,
): number[] {
  const hidden: number[] = [];
  boxes.forEach((box, index) => {
    const fullyShown =
      box.left >= scrollLeft - 1 && box.left + box.width <= scrollLeft + visibleWidth + 1;
    if (!fullyShown) hidden.push(index);
  });
  return hidden;
}

/**
 * Tabs that are links to child routes, so each tab has its own address and the back button works. On a narrow screen the row
 * scrolls sideways rather than squeezing the labels; a soft edge shows that more tabs lie beyond the edge, and a "More tabs"
 * menu lists the ones that do not fit so all of them stay reachable. Pass only the tabs the person may use.
 */
@Component({
  selector: 'app-tab-nav',
  imports: [RouterLink, RouterLinkActive, Menu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs-bar">
      <div
        class="tabs-frame"
        [class.tabs-frame--more-after]="moreAfter()"
        [class.tabs-frame--more-before]="moreBefore()"
      >
        <nav class="tabs" #row [attr.aria-label]="label()" (scroll)="measure()">
          <ul class="tabs__list">
            @for (tab of tabs(); track tab.label) {
              <li>
                <a
                  class="tab"
                  [routerLink]="tab.link"
                  routerLinkActive="tab--active"
                  ariaCurrentWhenActive="page"
                  [routerLinkActiveOptions]="{ exact: tab.exact ?? false }"
                  (isActiveChange)="showWhenActive($event, anchor)"
                  #anchor
                >
                  {{ tab.label }}
                </a>
              </li>
            }
          </ul>
        </nav>
      </div>
      @if (hidden().length > 0) {
        <app-menu label="More tabs" ariaLabel="More tabs" variant="ghost" align="end">
          @for (index of hidden(); track index) {
            <a class="menu__item" [routerLink]="tabs()[index]!.link">{{ tabs()[index]!.label }}</a>
          }
        </app-menu>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .tabs-bar {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      border-bottom: 1px solid var(--color-border);
    }

    app-menu {
      flex: none;
      font-size: var(--text-sm);
      white-space: nowrap;
    }

    .tabs-frame {
      position: relative;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
    }

    /* A soft edge on the side where more tabs lie beyond the screen: a shadow cast inwards from the frame's edge, never a gradient. */
    .tabs-frame::before,
    .tabs-frame::after {
      content: '';
      position: absolute;
      top: 4px;
      bottom: 4px;
      width: 2px;
      pointer-events: none;
      opacity: 0;
      transition: opacity var(--duration-fast);
    }

    .tabs-frame::before {
      left: 0;
      box-shadow: 8px 0 10px 4px rgb(16 24 40 / 22%);
    }

    .tabs-frame::after {
      right: 0;
      box-shadow: -8px 0 10px 4px rgb(16 24 40 / 22%);
    }

    .tabs-frame--more-before::before,
    .tabs-frame--more-after::after {
      opacity: 1;
    }

    .tabs {
      overflow-x: auto;
      scrollbar-width: none;
    }

    .tabs::-webkit-scrollbar {
      display: none;
    }

    .tabs__list {
      display: flex;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .tab {
      display: flex;
      align-items: center;
      min-height: var(--touch-target);
      padding: 0 6px;
      min-width: var(--touch-target);
      justify-content: center;
      border-bottom: 3px solid transparent;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
      transition:
        color var(--duration-fast),
        background-color var(--duration-fast),
        border-color var(--duration-fast);
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
    }

    .tab:focus-visible {
      outline-offset: -3px;
    }

    .tab:hover {
      color: var(--color-text);
      background: var(--color-surface-2);
    }

    .tab--active {
      border-bottom-color: var(--color-brand);
      background: var(--color-brand-soft);
      color: var(--color-brand-text);
    }

    @media (min-width: 48rem) {
      .tab {
        padding: 0 var(--space-4);
      }
    }
  `,
})
export class TabNav {
  readonly label = input.required<string>();
  readonly tabs = input.required<readonly TabLink[]>();

  protected readonly hidden = signal<readonly number[]>([]);
  protected readonly moreAfter = signal(false);
  protected readonly moreBefore = signal(false);

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        this.measure();
        const active = this.row().nativeElement.querySelector<HTMLElement>('[aria-current="page"]');
        if (active) this.showWhenActive(true, active);
      });
      observer.observe(this.row().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Works out which tabs are out of view, and on which side, whenever the row scrolls or changes size. */
  protected measure(): void {
    const row = this.row().nativeElement;
    const boxes = Array.from(row.querySelectorAll<HTMLElement>('.tab')).map((tab) => ({
      left: tab.offsetLeft,
      width: tab.offsetWidth,
    }));
    const outOfView =
      row.scrollWidth <= row.clientWidth + 1
        ? []
        : tabsOutOfView(boxes, row.scrollLeft, row.clientWidth);
    const same =
      outOfView.length === this.hidden().length &&
      outOfView.every((value, i) => value === this.hidden()[i]);
    if (!same) this.hidden.set(outOfView);
    this.moreAfter.set(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    this.moreBefore.set(row.scrollLeft > 1);
  }

  /**
   * With many tabs the row scrolls sideways on a phone, and the open tab could be off screen, leaving the person with no sign of where
   * they are. Only move the row when the active tab needs bringing into view.
   */
  protected showWhenActive(active: boolean, anchor: HTMLElement): void {
    if (!active) return;
    const row = this.row().nativeElement;
    if (row.scrollWidth <= row.clientWidth) return;
    if (
      anchor.offsetLeft >= row.scrollLeft &&
      anchor.offsetLeft + anchor.offsetWidth <= row.scrollLeft + row.clientWidth
    )
      return;
    row.scrollLeft = Math.max(0, anchor.offsetLeft - (row.clientWidth - anchor.offsetWidth) / 2);
    this.measure();
  }
}
