/** Who a draft belongs to, and the one place that decides where drafts are kept. See draft-storage for what a draft is. */
export const PREFIX = 'copx.draft.';

export interface DraftOwner {
  readonly tenantId: string;
  readonly userId: string;
}

export function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function keyOf(owner: DraftOwner, kind: string, recordId: string): string {
  return `${PREFIX}${owner.tenantId}.${owner.userId}.${kind}.${recordId}`;
}

/** Removes every draft of one person (on sign-out), so the next person on a shared phone finds none. */
export function clearDraftsOf(owner: DraftOwner): void {
  try {
    const store = storage();
    if (!store) return;
    const mine = `${PREFIX}${owner.tenantId}.${owner.userId}.`;
    const keys: string[] = [];
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(mine)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}
