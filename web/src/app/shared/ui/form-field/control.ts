import {
  DestroyRef,
  Directive,
  DoCheck,
  ElementRef,
  OnInit,
  Renderer2,
  inject,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { formatDateWithWeekday } from '../../presentation/business-time';
import { FormField } from './form-field';

let nextDateHint = 0;

/**
 * Marks the input, select or textarea inside a FormField: gives it the shared look and ties it to the field's label, hint
 * and error (id, aria-describedby, aria-invalid, aria-required). Outside a FormField it only applies the look.
 *
 * A date input also gets the date written the way the app writes dates ("Sat, 12 Dec 2026", in the person's style) in a line under
 * it, because the native control shows the phone's own order ("12/11/2026"), which a person used to day first can misread (audit UX-10).
 * The line is hidden from screen readers' reading of the label and the input points at it with `aria-describedby`. It shows nothing
 * while no date is chosen.
 */
@Directive({
  selector: 'input[appControl], select[appControl], textarea[appControl]',
  host: {
    class: 'input',
    '[attr.id]': 'field?.id ?? null',
    '[attr.aria-invalid]': "field?.invalid() ? 'true' : null",
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.aria-required]': "field?.required() ? 'true' : null",
    '(input)': 'showDate()',
    '(change)': 'showDate()',
  },
})
export class Control implements OnInit, DoCheck {
  protected readonly field = inject(FormField, { optional: true });
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private readonly ngControl = inject(NgControl, { optional: true, self: true });
  private readonly destroyRef = inject(DestroyRef);

  private hint: HTMLElement | null = null;
  private hintId: string | null = null;
  private shown = '';

  ngOnInit(): void {
    if (this.element.tagName !== 'INPUT' || this.element.type !== 'date') return;
    const parent = this.renderer.parentNode(this.element);
    if (!parent) return;
    this.hintId = `date-hint-${++nextDateHint}`;
    this.hint = this.renderer.createElement('span');
    this.renderer.addClass(this.hint, 'date-hint');
    this.renderer.setAttribute(this.hint, 'id', this.hintId);
    this.renderer.setAttribute(this.hint, 'aria-hidden', 'true');
    this.renderer.insertBefore(parent, this.hint, this.renderer.nextSibling(this.element));
    const watching = this.ngControl?.valueChanges?.subscribe(() => this.showDate());
    this.destroyRef.onDestroy(() => {
      watching?.unsubscribe();
      this.hint?.remove();
    });
    this.showDate();
  }

  ngDoCheck(): void {
    this.showDate();
  }

  /** The field's own hint and error ids, plus the date line when there is one. */
  protected describedBy(): string | null {
    const ids = [this.field?.describedBy() ?? null, this.hintId].filter(Boolean);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected showDate(): void {
    if (!this.hint) return;
    const value = this.element.value;
    if (value === this.shown) return;
    this.shown = value;
    this.hint.textContent = value ? formatDateWithWeekday(value) : '';
  }
}
