import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let nextDialogId = 0;

/**
 * A modal dialog on the native `<dialog>` element, which makes the rest of the page inert and handles the top layer. On top of
 * that it moves focus into the dialog when it opens (to the element marked `data-autofocus`, else the first control), keeps Tab
 * inside, closes on Escape or a click outside, and puts focus back where it was when it closes.
 *
 * Create it with `@if` when it is needed; it opens itself and emits `closed` however it is dismissed, so the parent turns its
 * flag off:
 *
 *     @if (confirming()) {
 *       <app-dialog title="Archive project" (closed)="confirming.set(false)">
 *         ...body...
 *         <div dialogActions class="dialog-actions"> ...buttons... </div>
 *       </app-dialog>
 *     }
 *
 * The body scrolls; the title and the actions stay in view. Set `locked` while a request is running so it cannot be dismissed.
 *
 * Set `hasChanges` (usually the form's `dirty`) while the person has typed something that is not saved: Escape, a tap outside, the
 * close button and a Cancel that calls `dismiss()` then ask "Discard what you typed?" instead of closing, with "Keep editing"
 * focused. The form stays as it was under the question.
 */
@Component({
  selector: 'app-dialog',
  imports: [Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      class="dialog"
      [class.dialog--sheet]="variant() === 'sheet'"
      [attr.aria-labelledby]="titleId"
      (cancel)="handleCancel($event)"
      (close)="handleClose()"
      (click)="handleClick($event)"
      (keydown)="handleKeydown($event)"
    >
      <div class="dialog__panel" [class.dialog__panel--asking]="asking()">
        <header class="dialog__header">
          <h2 class="dialog__title" [id]="titleId">{{ title() }}</h2>
          <button
            appButton
            variant="ghost"
            [icon]="true"
            type="button"
            aria-label="Close"
            (click)="dismiss()"
          >
            <app-icon name="close" />
          </button>
        </header>
        <div class="dialog__body"><ng-content /></div>
        <footer class="dialog__footer"><ng-content select="[dialogActions]" /></footer>
        @if (asking()) {
          <div class="dialog__discard" role="alertdialog" [attr.aria-labelledby]="titleId + '-discard'">
            <h3 class="dialog__discard-title" [id]="titleId + '-discard'">Discard what you typed?</h3>
            <p>Nothing has been saved yet, so what you typed will be lost.</p>
            <div class="dialog__discard-actions">
              <button appButton type="button" data-keep-editing (click)="keepEditing()">Keep editing</button>
              <button appButton variant="danger" type="button" data-discard (click)="discard()">Discard</button>
            </div>
          </div>
        }
      </div>
    </dialog>
  `,
  styles: `
    :host {
      display: contents;
    }

    .dialog {
      width: min(34rem, calc(100vw - 2 * var(--space-4)));
      max-width: none;
      padding: 0;
      border: 0;
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: var(--shadow-3);
      overflow: clip;
    }

    .dialog::backdrop {
      background: var(--color-overlay);
    }

    .dialog__panel {
      display: flex;
      flex-direction: column;
      max-height: min(88dvh, 44rem);
    }

    .dialog__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-3) 0 var(--space-6);
    }

    .dialog__title {
      font-size: var(--text-lg);
    }

    .dialog__body {
      flex: 1 1 auto;
      padding: var(--space-3) var(--space-6) var(--space-4);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .dialog__footer {
      padding: var(--space-4) var(--space-6);
      border-top: 1px solid var(--color-border);
    }

    .dialog__footer:empty {
      display: none;
    }

    /* While the discard question shows, the form stays mounted (so nothing typed is lost) but out of sight. */
    .dialog__panel--asking > .dialog__header,
    .dialog__panel--asking > .dialog__body,
    .dialog__panel--asking > .dialog__footer {
      display: none;
    }

    .dialog__discard {
      display: grid;
      gap: var(--space-3);
      padding: var(--space-6);
    }

    .dialog__discard-title {
      font-size: var(--text-lg);
    }

    .dialog__discard-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-3);
    }

    .dialog--sheet {
      width: 100%;
      margin: auto 0 0;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    }

    .dialog--sheet .dialog__panel {
      padding-bottom: var(--safe-bottom);
    }
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  /** "sheet" slides up from the bottom edge, for menus on a phone. */
  readonly variant = input<'dialog' | 'sheet'>('dialog');
  /** While true the dialog cannot be dismissed (a request is running). */
  readonly locked = input(false);
  /** True while the person has typed something that is not saved: dismissing then asks before it closes. */
  readonly hasChanges = input(false);
  /** Emitted once, however the dialog was dismissed. */
  readonly closed = output<void>();

  protected readonly titleId = `dialog-title-${++nextDialogId}`;
  /** The "Discard what you typed?" question is showing. */
  protected readonly asking = signal(false);

  private readonly dialogElement = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: HTMLElement | null = null;
  private element: HTMLDialogElement | null = null;
  private announcedClose = false;
  private destroyed = false;
  private readonly injector = inject(Injector);

  constructor() {
    afterNextRender(() => this.open());
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  /**
   * Closes the dialog the way Escape does: asks first when `hasChanges` is set. Does nothing while locked or while the question is
   * already showing.
   */
  dismiss(): void {
    if (this.locked() || this.asking()) return;
    if (this.hasChanges()) {
      this.asking.set(true);
      afterNextRender(() => this.dialogElement().nativeElement.querySelector<HTMLElement>('[data-keep-editing]')?.focus(), {
        injector: this.injector,
      });
      return;
    }
    this.close();
  }

  protected keepEditing(): void {
    this.asking.set(false);
    afterNextRender(() => this.focusFirst(this.dialogElement().nativeElement), { injector: this.injector });
  }

  protected discard(): void {
    this.asking.set(false);
    this.close();
  }

  private close(): void {
    this.dialogElement().nativeElement.close();
  }

  protected handleCancel(event: Event): void {
    // Escape: close it ourselves so every browser behaves the same. While the question shows, Escape means "keep editing".
    event.preventDefault();
    if (this.asking()) this.keepEditing();
    else this.dismiss();
  }

  protected handleClose(): void {
    if (this.announcedClose || this.destroyed) return;
    this.announcedClose = true;
    this.closed.emit();
  }

  protected handleClick(event: MouseEvent): void {
    // The panel fills the dialog, so a click that lands on the dialog itself is a click on the backdrop.
    if (event.target === this.dialogElement().nativeElement) this.dismiss();
  }

  protected handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.dialogElement().nativeElement;
    // While the discard question shows, Tab stays between its two buttons.
    const scope = this.asking() ? (dialog.querySelector<HTMLElement>('.dialog__discard') ?? dialog) : dialog;
    const focusable = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private open(): void {
    const dialog = this.dialogElement().nativeElement;
    this.element = dialog;
    const active = document.activeElement;
    this.opener = active instanceof HTMLElement && active !== document.body ? active : null;
    if (!dialog.open) dialog.showModal();
    this.focusFirst(dialog);
  }

  private focusFirst(dialog: HTMLDialogElement): void {
    const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]');
    if (preferred) {
      preferred.focus();
      return;
    }
    const inBody = dialog
      .querySelector<HTMLElement>('.dialog__body')
      ?.querySelector<HTMLElement>(FOCUSABLE);
    const inFooter = dialog
      .querySelector<HTMLElement>('.dialog__footer')
      ?.querySelector<HTMLElement>(FOCUSABLE);
    (inBody ?? inFooter ?? dialog.querySelector<HTMLElement>(FOCUSABLE))?.focus();
  }

  private teardown(): void {
    this.destroyed = true;
    if (this.element?.open) this.element.close();
    if (this.opener?.isConnected) this.opener.focus();
  }
}
