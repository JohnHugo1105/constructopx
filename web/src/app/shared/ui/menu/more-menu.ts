import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Icon } from '../icon/icon';
import { Viewport } from '../viewport/viewport';
import { Menu } from './menu';

/**
 * The quieter actions of a page, beside its main button: a full-width "More" in the side column of a wide screen, and "•••" on a phone or
 * tablet, where the bar at the bottom has no room for a word.
 *
 *     <app-more-menu label="More order actions">
 *       <button type="button" class="menu__item" (click)="close()">Close order</button>
 *     </app-more-menu>
 */
@Component({
  selector: 'app-more-menu',
  imports: [Icon, Menu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.display]': '"block"' },
  template: `
    <app-menu
      [ariaLabel]="label()"
      align="end"
      [block]="viewport.isDesktop()"
      [iconOnly]="!viewport.isDesktop()"
    >
      <span menuTrigger class="trigger">
        @if (viewport.isDesktop()) {
          More
        } @else {
          <app-icon name="more" [size]="20" />
        }
      </span>
      <ng-content />
    </app-menu>
  `,
  styles: `
    app-menu {
      display: block;
    }

    .trigger {
      display: inline-flex;
    }
  `,
})
export class MoreMenu {
  /** What the list holds, for people who hear the button ("More order actions"). */
  readonly label = input.required<string>();

  protected readonly viewport = inject(Viewport);
}
