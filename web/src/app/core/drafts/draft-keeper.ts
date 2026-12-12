import { DestroyRef, inject, signal } from '@angular/core';
import { SessionState } from '../session/session-state';
import { DraftOwner, StoredDraft, clearDraft, readDraft, writeDraft } from './draft-storage';

const SAVE_DELAY_MS = 600;

/**
 * Keeps one screen's typed work as a draft in the browser while it is being typed, and offers it back when the person returns.
 *
 *     private readonly draft = new DraftKeeper<MyDraft>('site-diary', () => `${projectId}.${date}`);
 *     this.draft.look();                  // sets `draft.offer` when an earlier draft exists
 *     this.draft.keep(value);             // on every change; an empty value removes the draft
 *     this.draft.clear();                 // after a successful save
 *
 * The banner shows "Restore what you typed on {date}" for `offer`; `restore()` hands the data back and `discard()` throws it away.
 * Create it in an injection context. It never holds pay, rates or personal details: the caller decides what the data is.
 */
export class DraftKeeper<T> {
  private readonly session = inject(SessionState);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: { readonly recordId: string; readonly data: T } | null = null;
  /** Binds a page's drafts to the person who opened it, including after session expiry. */
  private binding: { readonly owner: DraftOwner; readonly generation: number } | null = null;

  /** An earlier draft the person has not yet restored or discarded. */
  readonly offer = signal<StoredDraft<T> | null>(null);

  constructor(
    private readonly kind: string,
    private readonly recordId: () => string | null,
    /** True when the data holds nothing worth keeping, so the draft is removed instead of saved. */
    private readonly isEmpty: (data: T) => boolean,
  ) {
    const pageHide = () => this.flush();
    window.addEventListener('pagehide', pageHide);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('pagehide', pageHide);
      this.flush();
    });
  }

  /** Reads the draft for the current record and offers it. Call when the record is known (and again if it changes). */
  look(): void {
    const owner = this.owner();
    const id = this.recordId();
    this.offer.set(owner && id ? readDraft<T>(owner, this.kind, id) : null);
  }

  /** Writes (a moment later) or removes the draft for what is typed now. */
  keep(data: T): void {
    const id = this.recordId();
    if (!id || !this.owner()) return;
    // Typing over an offered draft means the person chose to start again.
    if (this.offer()) this.offer.set(null);
    this.pending = { recordId: id, data };
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  /** The offered draft's data, and the offer is closed (the draft stays until the next save or clear). */
  restore(): T | null {
    const offered = this.offer();
    this.offer.set(null);
    return offered?.data ?? null;
  }

  /** The person chose not to restore it. */
  discard(): void {
    this.offer.set(null);
    this.clear();
  }

  /** The work was saved: the draft is no longer needed. */
  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
    const owner = this.owner();
    const id = this.recordId();
    if (owner && id) clearDraft(owner, this.kind, id);
  }

  private flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const owner = this.owner();
    const pending = this.pending;
    this.pending = null;
    if (!owner || !pending) return;
    if (this.isEmpty(pending.data)) clearDraft(owner, this.kind, pending.recordId);
    else writeDraft(owner, this.kind, pending.recordId, pending.data);
  }

  private owner(): DraftOwner | null {
    const current = this.session.owner();
    const generation = this.session.draftGeneration();
    if (!this.binding && current) this.binding = { owner: current, generation };
    if (!this.binding || this.binding.generation !== generation) return null;
    const { owner } = this.binding;
    return !current || (current.tenantId === owner.tenantId && current.userId === owner.userId)
      ? owner
      : null;
  }
}
