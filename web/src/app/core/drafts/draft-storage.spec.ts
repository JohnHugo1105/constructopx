import { clearDraftsOf } from './draft-owner';
import { clearDraft, readDraft, writeDraft } from './draft-storage';

const ANA = { tenantId: 't1', userId: 'ana' };
const BEN = { tenantId: 't1', userId: 'ben' };
const OTHER_COMPANY = { tenantId: 't2', userId: 'ana' };

describe('draft storage', () => {
  beforeEach(() => localStorage.clear());

  it('keeps a draft for a record and hands it back with when it was kept', () => {
    writeDraft(ANA, 'site-diary', 'p1.new', { note: 'Poured the slab' }, new Date('2026-12-03T06:15:00Z'));

    expect(readDraft(ANA, 'site-diary', 'p1.new')).toEqual({
      savedAt: '2026-12-03T06:15:00.000Z',
      data: { note: 'Poured the slab' },
    });
  });

  it('keeps one person’s draft apart from another person’s and from another company’s', () => {
    writeDraft(ANA, 'site-diary', 'p1.new', { note: 'mine' });

    expect(readDraft(BEN, 'site-diary', 'p1.new')).toBeNull();
    expect(readDraft(OTHER_COMPANY, 'site-diary', 'p1.new')).toBeNull();
    expect(readDraft(ANA, 'change-order', 'p1.new')).toBeNull();
    expect(readDraft(ANA, 'site-diary', 'p2.new')).toBeNull();
  });

  it('removes one draft, and only that one', () => {
    writeDraft(ANA, 'site-diary', 'a', { n: 1 });
    writeDraft(ANA, 'site-diary', 'b', { n: 2 });

    clearDraft(ANA, 'site-diary', 'a');

    expect(readDraft(ANA, 'site-diary', 'a')).toBeNull();
    expect(readDraft(ANA, 'site-diary', 'b')).not.toBeNull();
  });

  it('removes every draft of a person on sign-out and leaves everyone else’s', () => {
    writeDraft(ANA, 'site-diary', 'a', { n: 1 });
    writeDraft(ANA, 'purchase-order', 'b', { n: 2 });
    writeDraft(BEN, 'site-diary', 'a', { n: 3 });
    localStorage.setItem('unrelated', 'keep me');

    clearDraftsOf(ANA);

    expect(readDraft(ANA, 'site-diary', 'a')).toBeNull();
    expect(readDraft(ANA, 'purchase-order', 'b')).toBeNull();
    expect(readDraft(BEN, 'site-diary', 'a')).not.toBeNull();
    expect(localStorage.getItem('unrelated')).toBe('keep me');
  });

  it('treats damaged storage as no draft instead of failing', () => {
    localStorage.setItem('copx.draft.t1.ana.site-diary.a', '{not json');
    localStorage.setItem('copx.draft.t1.ana.site-diary.b', JSON.stringify({ data: 1 }));

    expect(readDraft(ANA, 'site-diary', 'a')).toBeNull();
    expect(readDraft(ANA, 'site-diary', 'b')).toBeNull();
  });

  it('never blocks typing when the browser has no room or storage is switched off', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(() => writeDraft(ANA, 'site-diary', 'a', { n: 1 })).not.toThrow();

    full.mockRestore();
  });
});
