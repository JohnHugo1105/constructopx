import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { DraftKeeper } from './draft-keeper';

/** Extra typed work that sits beside the form's own fields (for example the lines added to an order). */
export interface DraftExtra<E> {
  /** The extra work as it is now. */
  read(): E;
  /** Puts back the extra work of a restored draft. */
  apply(value: E): void;
}

interface FormDraftData<E> {
  readonly values: Record<string, unknown>;
  readonly extra: E | null;
}

/**
 * Keeps what is typed in a form as a draft in this browser, and offers it back on the next visit ("Restore what you typed on
 * 3 Dec 2026, 2:15 pm"). Nothing is kept until the person changes something (the form is dirty), and the draft is removed on a
 * successful save (`clear()`) and when the person signs out. Use it only for forms whose fields hold no pay, rates or personal
 * details. Create it where the form is created (an injection context):
 *
 *     protected readonly draft = new FormDraft(this.form, 'site-diary', () => `${projectId}.new`);
 *     ... this.draft.look();   // when the record is known
 *     ... this.draft.clear();  // after the save went through
 */
export class FormDraft<F extends FormGroup, E = never> {
  private readonly keeper: DraftKeeper<FormDraftData<E>>;

  constructor(
    private readonly form: F,
    kind: string,
    recordId: () => string | null,
    private readonly extra?: DraftExtra<E>,
  ) {
    this.keeper = new DraftKeeper<FormDraftData<E>>(kind, recordId, () => !this.form.dirty);
    form.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.save());
  }

  /** The earlier draft not yet restored or discarded. */
  get offer() {
    return this.keeper.offer;
  }

  /** Reads the draft for the record and offers it. */
  look(): void {
    this.keeper.look();
  }

  /** Call when typed work outside the form's own fields changed (a line added to an order). */
  save(): void {
    if (!this.form.dirty) return;
    this.keeper.keep({ values: this.form.getRawValue(), extra: this.extra ? this.extra.read() : null });
  }

  /** Puts the draft's work back into the form. The form counts as changed again, so leaving still asks. */
  restore(): void {
    const draft = this.keeper.restore();
    if (!draft) return;
    this.form.patchValue(draft.values);
    if (this.extra && draft.extra !== null) this.extra.apply(draft.extra);
    this.form.markAsDirty();
  }

  discard(): void {
    this.keeper.discard();
  }

  /** The work was saved: remove the draft. */
  clear(): void {
    this.keeper.clear();
  }
}
