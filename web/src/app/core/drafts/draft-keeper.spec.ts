import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { signInForTest } from '../../testing/session-fixture';
import { SessionState } from '../session/session-state';
import { DraftKeeper } from './draft-keeper';
import { FormDraft } from './form-draft';
import { readDraft } from './draft-storage';

const ANA = { tenantId: 'tenant-1', userId: 'user-1' };

async function signedIn() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const session = TestBed.inject(SessionState);
  const backend = TestBed.inject(HttpTestingController);
  await signInForTest(session, backend);
  return { session, backend };
}

const inContext = <T>(make: () => T): T => runInInjectionContext(TestBed.inject(Injector), make);

describe('DraftKeeper', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('writes what is typed a moment after the last keystroke, not on every one', async () => {
    await signedIn();
    const keeper = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', (d) => d.note === ''));

    keeper.keep({ note: 'P' });
    keeper.keep({ note: 'Po' });
    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();

    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')!.data).toEqual({ note: 'Po' });
  });

  it('offers an earlier draft on return, hands it back on restore, and removes it on discard', async () => {
    await signedIn();
    const first = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', () => false));
    first.keep({ note: 'Poured the slab' });
    vi.advanceTimersByTime(700);

    const later = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', () => false));
    later.look();
    expect(later.offer()!.data).toEqual({ note: 'Poured the slab' });
    expect(later.restore()).toEqual({ note: 'Poured the slab' });
    expect(later.offer()).toBeNull();

    later.look();
    later.discard();
    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();
  });

  it('removes the draft once the work is saved, and drops a pending write', async () => {
    await signedIn();
    const keeper = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', () => false));
    keeper.keep({ note: 'x' });

    keeper.clear();
    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();
  });

  it('removes the draft when what is typed is empty again', async () => {
    await signedIn();
    const keeper = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', (d) => d.note === ''));
    keeper.keep({ note: 'x' });
    vi.advanceTimersByTime(700);

    keeper.keep({ note: '' });
    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();
  });

  it('still writes the draft after the session has expired, so the typed work is kept for the next sign-in', async () => {
    const { session } = await signedIn();
    const keeper = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', () => false));
    keeper.look();

    session.clear();
    keeper.keep({ note: 'typed after the session ended' });
    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')!.data).toEqual({ note: 'typed after the session ended' });
  });

  it('flushes a pending draft on page hide before the debounce has run', async () => {
    await signedIn();
    const keeper = inContext(() => new DraftKeeper('site-diary', () => 'p1', () => false));
    keeper.keep({ note: 'typed just before reloading' });

    window.dispatchEvent(new Event('pagehide'));

    expect(readDraft(ANA, 'site-diary', 'p1')?.data).toEqual({ note: 'typed just before reloading' });
  });

  it('does not recreate a draft after deliberate sign-out, even if page hide and destroy run first', async () => {
    const { session, backend } = await signedIn();
    const page = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const keeper = runInInjectionContext(page, () => new DraftKeeper('site-diary', () => 'p1', () => false));
    keeper.keep({ note: 'before signing out' });

    const signedOut = session.signOut();
    backend.expectOne('/api/identity/sign-out').flush(null, { status: 204, statusText: 'No Content' });
    await signedOut;
    window.dispatchEvent(new Event('pagehide'));
    page.destroy();
    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();
  });

  it('never flushes the old page into a different person’s drafts', async () => {
    const { session, backend } = await signedIn();
    const keeper = inContext(() => new DraftKeeper('site-diary', () => 'p1', () => false));
    keeper.keep({ note: 'Ana’s draft' });
    session.clear();
    await signInForTest(session, backend, { userId: 'user-2' });
    vi.advanceTimersByTime(700);

    expect(readDraft({ ...ANA, userId: 'user-2' }, 'site-diary', 'p1')).toBeNull();
  });

  it('keeps nothing for someone who is not signed in', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const keeper = inContext(() => new DraftKeeper<{ note: string }>('site-diary', () => 'p1', () => false));

    keeper.keep({ note: 'x' });
    vi.advanceTimersByTime(700);

    expect(localStorage.length).toBe(0);
  });
});

describe('FormDraft', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  const formOf = () => new FormGroup({ note: new FormControl('', { nonNullable: true }) });

  it('keeps nothing until the person changes something', async () => {
    await signedIn();
    const form = formOf();
    inContext(() => new FormDraft(form, 'site-diary', () => 'p1'));

    form.patchValue({ note: 'loaded from the server' });
    vi.advanceTimersByTime(700);

    expect(readDraft(ANA, 'site-diary', 'p1')).toBeNull();
  });

  it('keeps typed work, and puts it back as changed work on restore', async () => {
    await signedIn();
    const form = formOf();
    const draft = inContext(() => new FormDraft(form, 'site-diary', () => 'p1'));
    form.controls.note.setValue('Poured the slab');
    form.markAsDirty();
    form.controls.note.setValue('Poured the slab today');
    vi.advanceTimersByTime(700);

    const fresh = formOf();
    const returned = inContext(() => new FormDraft(fresh, 'site-diary', () => 'p1'));
    returned.look();
    expect(returned.offer()).not.toBeNull();
    returned.restore();

    expect(fresh.getRawValue()).toEqual({ note: 'Poured the slab today' });
    expect(fresh.dirty).toBe(true);
    void draft;
  });

  it('carries extra typed work such as order lines', async () => {
    await signedIn();
    const lines: string[] = [];
    const form = formOf();
    const draft = inContext(
      () =>
        new FormDraft(form, 'purchase-order', () => 'new', {
          read: () => [...lines],
          apply: (value: string[]) => lines.push(...value),
        }),
    );
    lines.push('Rebar 12mm');
    form.markAsDirty();
    draft.save();
    vi.advanceTimersByTime(700);

    lines.length = 0;
    draft.look();
    draft.restore();

    expect(lines).toEqual(['Rebar 12mm']);
  });
});
