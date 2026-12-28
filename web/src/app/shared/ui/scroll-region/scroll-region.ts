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

/**
 * The box a wide table scrolls sideways in (the shared `.table-wrap`), edge to edge in its panel. Only while the table really is wider
 * than the box is it a labelled stop for the keyboard with a short "Scroll sideways" hint under it, so a table that fits carries no
 * extra words and no extra Tab.
 */
@Component({
  selector: 'app-scroll-region',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="table-wrap"
      [attr.role]="overflowing() ? 'region' : null"
      [attr.tabindex]="overflowing() ? 0 : null"
      [attr.aria-label]="overflowing() ? label() : null"
      #region
    >
      <ng-content />
    </div>
    @if (overflowing()) {
      <p class="scroll-hint">Scroll sideways to see more columns.</p>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .scroll-hint {
      padding: 10px 14px;
      border-top: 1px solid var(--color-border);
      font-size: var(--text-sm);
      color: var(--color-text-muted);
    }

    @media (min-width: 48rem) {
      .scroll-hint {
        padding-inline: 20px;
      }
    }
  `,
})
export class ScrollRegion {
  /** What the region holds, read out when it takes focus ("Budget lines"). */
  readonly label = input.required<string>();

  protected readonly overflowing = signal(false);
  private readonly region = viewChild.required<ElementRef<HTMLElement>>('region');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.region().nativeElement;
      const measure = () => this.overflowing.set(element.scrollWidth > element.clientWidth + 1);
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      for (const child of Array.from(element.children)) observer.observe(child);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
