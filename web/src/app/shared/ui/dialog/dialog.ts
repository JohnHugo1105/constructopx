import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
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

/** A field to fill in, as against a button or a link. */
const FIELD =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

let nextDialogId = 0;

/** Where the keyboard starts in a part of the dialog: its first control, and in a group of radio buttons the chosen one. */
function startIn(part: HTMLElement | null, what = FOCUSABLE): HTMLElement | null {
  if (!part) return null;
  const first = part.matches(what) ? part : part.querySelector<HTMLElement>(what);
  if (!(first instanceof HTMLInputElement) || first.type !== 'radio' || first.checked) return first;
  const group = Array.from(part.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  return group.find((radio) => radio.checked && radio.name === first.name) ?? first;
}

/**
 * A modal dialog on the native `<dialog>` element, which makes the rest of the page inert and handles the top layer. It opens as a
 * panel: at the side of a wide screen, so the page it is about stays in view, and rising from the bottom edge of a phone. A short
 * question ("Archive this project?") opens as a small card in the middle instead; a title that ends in a question mark says so.
 *
 * It moves focus into the dialog when it opens (to the element marked `data-autofocus`, else the first control; when the form is
 * still loading, to its first field once that arrives), keeps Tab inside, closes on Escape or a click outside, and puts focus back
 * where it was when it closes.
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
      [class.dialog--question]="isQuestion()"
      [attr.aria-labelledby]="titleId"
      (cancel)="handleCancel($event)"
      (close)="handleClose()"
      (mousedown)="handlePress($event)"
      (click)="handleClick($event)"
      (keydown)="handleKeydown($event)"
    >
      <div class="dialog__panel" [class.dialog__panel--asking]="asking()">
        <header class="dialog__header">
          <div class="dialog__heading">
            <h2 class="dialog__title" [id]="titleId">{{ title() }}</h2>
            @if (subtitle()) {
              <p class="dialog__subtitle">{{ subtitle() }}</p>
            }
          </div>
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
    /* On a phone every dialog rises from the bottom edge, where the thumb is. */
    .dialog {
      width: 100%;
      max-width: none;
      max-height: 93dvh;
      margin: auto 0 0;
      padding: 0;
      border: 0;
      border-radius: 16px 16px 0 0;
      background: var(--color-surface);
      color: var(--color-text);
      box-shadow: var(--shadow-3);
      overflow: clip;
    }
    .dialog[open] {
      animation: dialog-rise 0.22s var(--ease-out);
    }
    .dialog::backdrop {
      background: var(--color-overlay);
    }
    .dialog__panel {
      display: flex;
      flex-direction: column;
      max-height: 93dvh;
      padding-bottom: var(--safe-bottom);
    }
    .dialog__header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-3);
      padding: 14px 8px 12px 16px;
      border-bottom: 1px solid var(--color-border);
    }
    .dialog__heading {
      min-width: 0;
      padding-top: 7px;
    }
    .dialog__title {
      font-size: var(--text-xl);
      line-height: 1.25;
      letter-spacing: -0.012em;
    }
    .dialog__subtitle {
      margin-top: 3px;
      color: var(--color-text-muted);
    }
    .dialog__body {
      flex: 1 1 auto;
      min-height: 0;
      padding: 16px 16px 20px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .dialog__footer {
      padding: 12px 16px 14px;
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
      font-size: var(--text-xl);
    }
    .dialog__discard-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: var(--space-2);
    }
    .dialog__discard-actions .btn {
      flex: 1 1 10rem;
    }
    /* A question has no room to waste: no lines between its three parts. */
    .dialog--question .dialog__header,
    .dialog--question .dialog__footer {
      border: 0;
    }
    .dialog--question .dialog__header {
      padding-bottom: 0;
    }
    .dialog--question .dialog__body {
      padding-block: 8px 10px;
    }
    @media (min-width: 48rem) {
      .dialog:not(.dialog--question) {
        width: min(540px, 100%);
        height: 100dvh;
        max-height: none;
        margin: 0 0 0 auto;
        border-radius: 0;
      }
      .dialog[open]:not(.dialog--question) {
        animation-name: dialog-slide;
      }
      .dialog:not(.dialog--question) .dialog__panel {
        height: 100%;
        max-height: none;
      }
      .dialog__header {
        padding: 18px 16px 14px 26px;
      }
      .dialog__body {
        padding: 20px 26px 26px;
      }
      .dialog__footer {
        padding: 14px 26px 18px;
      }
      .dialog--question {
        width: min(31rem, calc(100vw - 2 * var(--space-6)));
        max-height: min(88dvh, 44rem);
        margin: auto;
        border-radius: var(--radius-xl);
      }
      .dialog--question .dialog__panel {
        max-height: min(88dvh, 44rem);
      }
      .dialog--question .dialog__header {
        padding: 14px 12px 0 24px;
      }
      .dialog--question .dialog__body {
        padding: 8px 24px 12px;
      }
      .dialog--question .dialog__footer {
        padding: 10px 24px 20px;
      }
    }
    @keyframes dialog-rise {
      from {
        transform: translateY(32px);
        opacity: 0;
      }
    }
    @keyframes dialog-slide {
      from {
        transform: translateX(40px);
        opacity: 0;
      }
    }
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  /** One line under the title: what the panel is about ("PO-0003, Tilemart Cebu"). */
  readonly subtitle = input('');
  /** "panel" is the side panel, "question" the small card. Left out, a title that ends in a question mark is a question. */
  readonly variant = input<'panel' | 'question' | null>(null);
  /** While true the dialog cannot be dismissed (a request is running). */
  readonly locked = input(false);
  /** True while the person has typed something that is not saved: dismissing then asks before it closes. */
  readonly hasChanges = input(false);
  /** Emitted once, however the dialog was dismissed. */
  readonly closed = output<void>();

  protected readonly titleId = `dialog-title-${++nextDialogId}`;
  protected readonly isQuestion = computed(
    () => (this.variant() ?? (this.title().trim().endsWith('?') ? 'question' : 'panel')) === 'question',
  );
  /** The "Discard what you typed?" question is showing. */
  protected readonly asking = signal(false);

  private readonly dialogElement = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: HTMLElement | null = null;
  private element: HTMLDialogElement | null = null;
  private arrival: MutationObserver | null = null;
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

  /**
   * A question sits in the middle of the screen and grows when a field says what is missing. Pressing Cancel must not bring that
   * message up, or the button would move away from under the pointer: the field keeps the keyboard until the press is over.
   */
  protected handlePress(event: MouseEvent): void {
    const pressed = event.target instanceof Element ? event.target.closest('button[type="button"]') : null;
    if (this.isQuestion() && pressed?.closest('.dialog__header, .dialog__footer')) event.preventDefault();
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
    this.focusWhenLoaded(dialog);
  }

  private focusFirst(dialog: HTMLDialogElement): void {
    const part = (selector: string) => dialog.querySelector<HTMLElement>(selector);
    const start =
      startIn(part('[data-autofocus]')) ??
      startIn(part('.dialog__body')) ??
      startIn(part('.dialog__footer')) ??
      startIn(dialog);
    start?.focus();
  }

  /** A form that still reads its choices has no field yet. Its first one takes the focus when it arrives, unless the person moved on. */
  private focusWhenLoaded(dialog: HTMLDialogElement): void {
    const body = dialog.querySelector<HTMLElement>('.dialog__body');
    const started = document.activeElement;
    if (!body || startIn(body)) return;
    this.arrival = new MutationObserver(() => {
      const field = startIn(body, FIELD);
      if (!field && document.activeElement === started) return;
      this.arrival?.disconnect();
      if (document.activeElement === started) field?.focus();
    });
    this.arrival.observe(body, { childList: true, subtree: true });
  }

  private teardown(): void {
    this.destroyed = true;
    this.arrival?.disconnect();
    if (this.element?.open) this.element.close();
    if (this.opener?.isConnected) this.opener.focus();
  }
}
