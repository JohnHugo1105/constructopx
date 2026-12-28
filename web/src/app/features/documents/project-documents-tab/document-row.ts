import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { Menu } from '../../../shared/ui/menu/menu';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { ChipLook, DocumentActions } from '../documents-presentation';
import { DocumentListItem } from '../documents.models';

/** One document as the tab shows it, already worded by the tab. */
export interface DocumentRowView {
  readonly item: DocumentListItem;
  readonly chip: ChipLook | null;
  /** "PDF, 1.2 MB, added by Ana Reyes on 3 Dec 2026", with the number once there is more than one version. */
  readonly meta: string;
  /** "Download" or "Open link". */
  readonly open: string;
  readonly openLabel: string;
  /** A file downloads; a link opens in a new tab. */
  readonly download: boolean;
  readonly href: string;
  /** It has older versions to look at. */
  readonly earlier: boolean;
  /** It has run out or soon will, and the person may add the renewed copy. */
  readonly renew: boolean;
  readonly can: DocumentActions;
}

export type DocumentRowStep = 'version' | 'versions' | 'details' | 'void';

/**
 * One document in the list: its title and description, its newest version in one line, a chip when its date is near or past, the download
 * or link as the row's own action, and the rest (a new version, earlier versions, details, void) one step away in "More". One that has run
 * out, or soon will, also offers the step that settles it. A reader sees only what they can use.
 */
@Component({
  selector: 'li[app-document-row]',
  imports: [Button, Icon, Menu, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'document' },
  template: `
    <div class="document__text">
      <h4 class="document__title">{{ row().item.title }}</h4>
      @if (row().item.description) {
        <p>{{ row().item.description }}</p>
      }
      <p class="text-small text-muted">{{ row().meta }}</p>
    </div>
    <div class="document__end">
      @if (row().chip; as chip) {
        <app-status-chip [label]="chip.label" [tone]="chip.tone" [icon]="chip.icon" />
      }
      @if (row().renew) {
        <button appButton type="button" (click)="chosen.emit('version')">
          Add the renewed copy
        </button>
      }
      <a
        appButton
        [href]="row().href"
        [attr.download]="row().download ? '' : null"
        [attr.target]="row().download ? null : '_blank'"
        [attr.rel]="row().download ? null : 'noopener noreferrer'"
        [attr.aria-label]="row().openLabel"
        >{{ row().open }}</a
      >
      @if (!row().can.addVersion && row().earlier) {
        <button appButton variant="ghost" type="button" (click)="chosen.emit('versions')">
          Earlier versions
        </button>
      }
    </div>
    @if (row().can.addVersion) {
      <app-menu
        class="document__more"
        [iconOnly]="true"
        align="end"
        variant="ghost"
        [ariaLabel]="'More actions for ' + row().item.title"
      >
        <app-icon menuTrigger name="more" />
        <button type="button" class="menu__item" (click)="chosen.emit('version')">
          Add a new version
        </button>
        @if (row().earlier) {
          <button type="button" class="menu__item" (click)="chosen.emit('versions')">
            Earlier versions
          </button>
        }
        <button type="button" class="menu__item" (click)="chosen.emit('details')">
          Change details
        </button>
        <button type="button" class="menu__item" (click)="chosen.emit('void')">
          Void document
        </button>
      </app-menu>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px 12px;
      padding: 12px 14px;
    }
    .document__text {
      overflow-wrap: anywhere;
    }
    .document__title {
      font-size: var(--text-md);
      font-weight: 600;
    }
    .document__end {
      display: flex;
      flex-wrap: wrap;
      grid-row: 2;
      grid-column: 1 / -1;
      align-items: center;
      gap: 8px 12px;
    }
    .document__more {
      grid-row: 1;
      grid-column: 2;
      margin: -6px -8px 0 0;
    }
    @media (min-width: 56.25rem) {
      :host {
        grid-template-columns: minmax(0, 1fr) auto 44px;
        align-items: center;
        padding-inline: 20px;
      }
      .document__end {
        grid-row: 1;
        grid-column: 2;
        justify-content: flex-end;
      }
      .document__more {
        grid-column: 3;
        margin: 0;
      }
    }
  `,
})
export class DocumentRow {
  readonly row = input.required<DocumentRowView>();
  readonly chosen = output<DocumentRowStep>();
}
