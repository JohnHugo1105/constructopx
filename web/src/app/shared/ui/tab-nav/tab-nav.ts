import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { bestMatch, pathOf } from '../../../core/navigation/address';
import { Menu } from '../menu/menu';

export interface TabLink {
  readonly label: string;
  /** An absolute link such as `['/projects', id, 'budget']`. */
  readonly link: readonly unknown[];
  /** Active only on exactly this link (use for the first tab, whose link is a prefix of the others). */
  readonly exact?: boolean;
  /** Other addresses that belong to the tab: "Money" of a project stays open on its costs, orders and bills. */
  readonly also?: readonly (readonly unknown[])[];
}

/** What the "More" button takes of the row, in pixels. */
const MORE_WIDTH = 96;

/**
 * The tabs a row of this width cannot show: they wait in the "More" menu. The row fills from the start, and the open tab always has its
 * place in it, so the person sees where they are. Nothing is hidden while everything fits (or while nothing can be measured).
 */
export function tabsThatWait(widths: readonly number[], available: number, open: number): number[] {
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= available + 1) return [];
  const room = available - MORE_WIDTH;
  const shown = new Set<number>(open >= 0 ? [open] : []);
  let used = open >= 0 ? widths[open]! : 0;
  for (const [index, width] of widths.entries()) {
    if (index === open) continue;
    if (used + width > room) break;
    shown.add(index);
    used += width;
  }
  return widths.flatMap((_, index) => (shown.has(index) ? [] : [index]));
}

/**
 * Tabs that are links, so each one has its own address and the back button works. `variant="switch"` draws the second level inside a
 * tab (Money: Budget, Costs, Orders) as one sunk box with the open view raised in it, so the two levels never look alike.
 *
 * On a narrow screen the tabs that do not fit wait in a "More" menu at the end of the row, so no label is squeezed or cut off and every tab
 * stays one tap away. Pass only the tabs the person may use.
 */
@Component({
  selector: 'app-tab-nav',
  imports: [RouterLink, Menu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="tabs-bar"
      [class.tabs-bar--switch]="variant() === 'switch'"
      [class.tabs-bar--fit]="variant() === 'tabs' && hidden().length === 0"
    >
      <nav [attr.aria-label]="label()">
        <ul class="tabs__list" #row>
          @for (tab of tabs(); track tab.label; let index = $index) {
            <li [class.waits]="hidden().includes(index)">
              <a
                class="tab"
                [class.tab--active]="index === active()"
                [attr.aria-current]="index === active() ? 'page' : null"
                [routerLink]="tab.link"
              >
                {{ tab.label }}
              </a>
            </li>
          }
        </ul>
      </nav>
      @if (hidden().length > 0) {
        <app-menu label="More" ariaLabel="More tabs" variant="ghost" align="end">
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
      min-width: 0;
    }
    .tabs-bar {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-1);
      border-bottom: 1px solid var(--color-border);
    }
    .tabs__list {
      display: flex;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* Still measured, so the row knows when it fits again, but neither drawn nor a stop for the keyboard: the "More" menu has it. */
    .waits {
      position: absolute;
      visibility: hidden;
    }
    .tab {
      position: relative;
      display: flex;
      align-items: center;
      min-height: 46px;
      padding: 0 11px;
      border-radius: var(--radius-md) var(--radius-md) 0 0;
      color: var(--color-text-muted);
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
    }
    .tab:hover {
      color: var(--color-text);
      background: var(--color-surface-2);
    }
    .tab:focus-visible {
      outline-offset: -3px;
    }
    .tab--active {
      color: var(--color-brand-text);
      font-weight: 600;
    }
    .tab--active::after {
      content: '';
      position: absolute;
      right: 9px;
      bottom: 0;
      left: 9px;
      height: 3px;
      border-radius: 3px 3px 0 0;
      background: var(--color-brand);
    }
    /* On a phone the tabs that all fit share its width. */
    @media (max-width: 47.99rem) {
      .tabs-bar:not(.tabs-bar--switch) .tab {
        min-width: var(--touch-target);
        justify-content: center;
        padding: 0 6px;
      }
      .tabs-bar:not(.tabs-bar--switch) .tab--active::after {
        right: 4px;
        left: 4px;
      }
      .tabs-bar--fit nav {
        flex: 1 1 auto;
      }
      .tabs-bar--fit li {
        flex: 1 1 auto;
      }
    }
    /* The second level: a sunk box, with the open view raised inside it. */
    .tabs-bar--switch {
      width: fit-content;
      max-width: 100%;
      padding: 3px;
      border: 1px solid var(--color-border);
      border-radius: 10px;
      background: var(--color-surface-2);
    }
    .tabs-bar--switch .tab {
      min-height: var(--touch-target);
      border: 1px solid transparent;
      border-radius: 7px;
    }
    .tabs-bar--switch .tab--active {
      border-color: var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-text);
    }
    .tabs-bar--switch .tab--active::after {
      display: none;
    }
    @media (min-width: 48rem) {
      .tab {
        padding: 0 14px;
      }
    }
  `,
})
export class TabNav {
  readonly label = input.required<string>();
  readonly tabs = input.required<readonly TabLink[]>();
  readonly variant = input<'tabs' | 'switch'>('tabs');

  protected readonly hidden = signal<readonly number[]>([]);
  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly router = inject(Router);
  private readonly path = signal(pathOf(this.router.url));

  /** The position of the open tab: the one whose address, or one of its other addresses, is the longest match. -1 when none is. */
  protected readonly active = computed(() => {
    const path = this.path();
    return bestMatch(
      path,
      this.tabs().map((tab) => {
        const own = this.addressOf(tab.link);
        const mine = tab.exact && own !== path ? [] : [own];
        return [...mine, ...(tab.also ?? []).map((link) => this.addressOf(link))];
      }),
    );
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);
    this.router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((event) => {
      if (event instanceof NavigationEnd) this.path.set(pathOf(event.urlAfterRedirects));
    });
    effect(() => {
      this.active();
      this.tabs();
      afterNextRender(() => this.measure(), { injector });
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      // The host's width follows the screen; the row's follows its words too, which change when the font arrives.
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.host);
      observer.observe(this.row().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** Works out which tabs wait in the menu, whenever the screen, the words or the open tab change. */
  private measure(): void {
    const widths = Array.from(this.row().nativeElement.children, (item) => (item as HTMLElement).offsetWidth);
    // The sunk box has a line and a little room around its tabs.
    const available = this.host.clientWidth - (this.variant() === 'switch' ? 8 : 0);
    const waiting = tabsThatWait(widths, available, this.active());
    const now = this.hidden();
    if (waiting.length !== now.length || waiting.some((value, i) => value !== now[i])) this.hidden.set(waiting);
  }

  private addressOf(link: readonly unknown[]): string {
    return pathOf(this.router.serializeUrl(this.router.createUrlTree([...link] as string[])));
  }
}
