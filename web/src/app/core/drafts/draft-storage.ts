/**
 * Drafts of typed work, kept in this browser's `localStorage` (so they survive a dropped connection, an expired session and a
 * closed tab) under a key made of the company, the person and the record, so one person never sees another's. A draft holds only
 * what was typed in the form: never pay, rates, ids of documents or personal details (callers choose what goes in).
 */
import { DraftOwner, keyOf, storage } from './draft-owner';

export type { DraftOwner };

export interface StoredDraft<T> {
  /** When the draft was last written (ISO 8601). */
  readonly savedAt: string;
  readonly data: T;
}

/** The draft for the record, or null when there is none or it cannot be read. */
export function readDraft<T>(owner: DraftOwner, kind: string, recordId: string): StoredDraft<T> | null {
  try {
    const text = storage()?.getItem(keyOf(owner, kind, recordId));
    if (!text) return null;
    const value = JSON.parse(text) as Partial<StoredDraft<T>> | null;
    return value && typeof value.savedAt === 'string' && value.data !== undefined
      ? { savedAt: value.savedAt, data: value.data }
      : null;
  } catch {
    return null;
  }
}

/** Keeps the draft. Storage that is full or switched off simply means no draft: typing is never blocked by it. */
export function writeDraft<T>(owner: DraftOwner, kind: string, recordId: string, data: T, now: Date = new Date()): void {
  try {
    storage()?.setItem(keyOf(owner, kind, recordId), JSON.stringify({ savedAt: now.toISOString(), data }));
  } catch {
    // No room, or private browsing: carry on without a draft.
  }
}

export function clearDraft(owner: DraftOwner, kind: string, recordId: string): void {
  try {
    storage()?.removeItem(keyOf(owner, kind, recordId));
  } catch {
    // Nothing to clear.
  }
}
