import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NeedsActionState } from '../../features/needs-action/needs-action-state';
import { Dialog } from '../../shared/ui/dialog/dialog';
import { Icon } from '../../shared/ui/icon/icon';
import { NavSection } from './navigation';

/**
 * The phone's "More" sheet: every destination that did not fit on the bottom bar, under its Money, People or Site heading. It is
 * fetched the first time someone taps More, so the dialog code stays out of the first download.
 */
@Component({
  selector: 'app-more-sheet',
  imports: [RouterLink, Dialog, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shell.scss',
  template: `
    <app-dialog title="More" variant="sheet" (closed)="closed.emit()">
      @for (section of sections(); track $index) {
        @if (section.heading) {
          <h3 class="nav-heading" [id]="'more-' + section.heading">{{ section.heading }}</h3>
        }
        <ul class="more-list" [attr.aria-labelledby]="section.heading ? 'more-' + section.heading : null">
          @for (item of section.items; track item.link) {
            <li>
              <a
                class="more-list__link"
                [routerLink]="item.link"
                [attr.aria-label]="
                  item.showsWaitingCount && waiting.count() > 0 ? item.label + ', ' + waiting.count() + ' waiting' : null
                "
                (click)="closed.emit()"
              >
                <app-icon [name]="item.icon" />
                {{ item.label }}
                @if (item.showsWaitingCount && waiting.badge()) {
                  <span class="nav-badge nav-badge--end" aria-hidden="true">{{ waiting.badge() }}</span>
                }
              </a>
            </li>
          }
        </ul>
      }
    </app-dialog>
  `,
})
export class MoreSheet {
  readonly sections = input.required<readonly NavSection[]>();
  readonly closed = output<void>();
  protected readonly waiting = inject(NeedsActionState);
}
