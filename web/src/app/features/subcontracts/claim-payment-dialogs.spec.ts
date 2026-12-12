import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ClaimDialog } from './claim-dialog';
import { PaymentDialog } from './payment-dialog';
import { SubcontractsApi } from './subcontracts-api';
import { claim, draftClaim, subcontract } from './subcontracts.fixtures';
import { ClaimPreview, Subcontract, SubcontractClaim } from './subcontracts.models';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const PREVIEW: ClaimPreview = {
  cumulativeWorkMinor: 60_000_000,
  previousCumulativeMinor: 25_000_000,
  thisClaimBaseMinor: 35_000_000,
  netMinor: 35_000_000,
  vatMinor: 4_200_000,
  grossMinor: 39_200_000,
  retentionMinor: 3_920_000,
  withholdingMinor: 700_000,
  netPayableMinor: 34_580_000,
};

const rejected = (detail: string, errors: Record<string, string[]> = {}) =>
  new ApiError({ status: 422, title: 'Some details need your attention', detail, code: 'validation_failed', errors });

const waitForTyping = () => new Promise((resolve) => setTimeout(resolve, 420));

async function prepare(api: Record<string, Mock<Call>>) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SubcontractsApi, useValue: api }],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
}

async function claimDialog(options: { draft?: SubcontractClaim | null; api?: Record<string, Mock<Call>>; sub?: Subcontract } = {}) {
  await prepare({ previewClaim: stub(() => of(PREVIEW)), ...options.api });
  const fixture = TestBed.createComponent(ClaimDialog);
  fixture.componentRef.setInput('subcontract', options.sub ?? subcontract());
  fixture.componentRef.setInput('claim', options.draft ?? null);
  const saved = vi.fn();
  const reloaded = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  fixture.componentInstance.reloaded.subscribe(reloaded);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, saved, reloaded };
}

describe('ClaimDialog', () => {
  it('says what is already certified so the person enters work to date, not this claim', async () => {
    const { root } = await claimDialog();

    expect(text(root, 'dialog h2')).toBe('New claim');
    expect(text(root, '.field__hint')).toContain('₱250,000.00 is already certified, out of ₱1,000,000.00.');
    expect(text(root, '.preview')).toContain('Enter the work done to date to see what this claim comes to.');
  });

  it('shows the server’s breakdown once typing pauses, and asks for it once rather than per keystroke', async () => {
    const previewClaim = stub(() => of(PREVIEW));
    const { fixture, root } = await claimDialog({ api: { previewClaim } });

    type(root, 'app-money-input input', '6');
    type(root, 'app-money-input input', '60');
    type(root, 'app-money-input input', '600,000.00');
    await waitForTyping();
    await settle(fixture);

    expect(previewClaim).toHaveBeenCalledOnce();
    expect(previewClaim).toHaveBeenCalledWith('s1', 60_000_000);
    expect(texts(root, '.preview__row')).toEqual([
      'This claim (before VAT)₱350,000.00',
      'VAT₱42,000.00',
      'Total with VAT₱392,000.00',
      'Retention held- ₱39,200.00',
      'Withholding tax- ₱7,000.00',
      'To pay on this claim₱345,800.00',
    ]);
  });

  it('shows the server’s reason when the amount cannot be claimed, and keeps the form usable', async () => {
    const previewClaim = stub(() => throwError(() => rejected('Over the contract sum.', { cumulativeWorkMinor: ['More than the contract sum allows.'] })));
    const { fixture, root } = await claimDialog({ api: { previewClaim } });

    type(root, 'app-money-input input', '2,000,000.00');
    await waitForTyping();
    await settle(fixture);

    expect(text(root, '.preview__message')).toBe('More than the contract sum allows.');
    expect(root.querySelector('.preview__row')).toBeNull();
  });

  it('saves a draft against the version the person saw, with a request id that makes a retry safe', async () => {
    const updated = subcontract({ version: 5 });
    const draftClaimCall = stub(() => of(updated));
    const { fixture, root, saved } = await claimDialog({ api: { draftClaim: draftClaimCall } });

    type(root, 'app-money-input input', '600,000.00');
    type(root, 'textarea', ' Second floor slab ');
    buttonNamed(root, 'Save draft claim').click();
    await settle(fixture);

    expect(draftClaimCall).toHaveBeenCalledOnce();
    const [id, input, version, requestId] = draftClaimCall.mock.calls[0]!;
    expect(id).toBe('s1');
    expect(input).toEqual(expect.objectContaining({ cumulativeWorkMinor: 60_000_000, notes: 'Second floor slab' }));
    expect(version).toBe(4);
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved).toHaveBeenCalledWith(updated);
  });

  it('asks for the work done before saving, and sends nothing without it', async () => {
    const draftClaimCall = stub(() => of(subcontract()));
    const { fixture, root } = await claimDialog({ api: { draftClaim: draftClaimCall } });

    buttonNamed(root, 'Save draft claim').click();
    await settle(fixture);

    expect(draftClaimCall).not.toHaveBeenCalled();
    expect(text(root, '.field__error')).toContain('Enter the value of all work done so far.');
  });

  it('edits the open draft with its own figures, and saves it as a change', async () => {
    const updateClaim = stub(() => of(subcontract({ version: 5 })));
    const { fixture, root } = await claimDialog({ draft: draftClaim(), api: { updateClaim } });
    await settle(fixture);

    expect(text(root, 'dialog h2')).toBe('Update the draft claim');
    buttonNamed(root, 'Save claim').click();
    await settle(fixture);

    expect(updateClaim).toHaveBeenCalledWith('s1', 'c2', expect.objectContaining({ cumulativeWorkMinor: 60_000_000 }), 4);
  });

  it('offers a reload when someone else changed the subcontract', async () => {
    const conflict = new ApiError({ status: 409, title: 'Someone else changed this', detail: 'Reload to see the latest.', code: 'concurrency_conflict' });
    const draftClaimCall = stub(() => throwError(() => conflict));
    const { fixture, root, reloaded } = await claimDialog({ api: { draftClaim: draftClaimCall } });

    type(root, 'app-money-input input', '600,000.00');
    buttonNamed(root, 'Save draft claim').click();
    await settle(fixture);
    buttonNamed(root, 'Reload subcontract').click();

    expect(reloaded).toHaveBeenCalledOnce();
  });
});

async function paymentDialog(options: { target?: SubcontractClaim | null; api?: Record<string, Mock<Call>>; sub?: Subcontract } = {}) {
  await prepare({ ...options.api });
  const fixture = TestBed.createComponent(PaymentDialog);
  fixture.componentRef.setInput('subcontract', options.sub ?? subcontract());
  fixture.componentRef.setInput('claim', options.target === undefined ? claim() : options.target);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await settle(fixture);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, saved };
}

describe('PaymentDialog', () => {
  it('starts from what is still owed on the claim and says nothing is paid from here', async () => {
    const { root } = await paymentDialog();

    expect(text(root, 'dialog h2')).toBe('Record payment for claim 1');
    expect(text(root, '.stack > p')).toContain('₱247,000.00 is still owed on this claim.');
    expect(text(root, '.stack > p')).toContain('This only records the payment; nothing is paid from here.');
    expect(root.querySelector<HTMLInputElement>('app-money-input input')!.value).toBe('247,000.00');
  });

  it('records a claim payment in minor units against the version the person saw, with a request id', async () => {
    const updated = subcontract({ version: 5 });
    const payClaim = stub(() => of(updated));
    const { fixture, root, saved } = await paymentDialog({ api: { payClaim } });

    type(root, 'app-money-input input', '100,000.00');
    type(root, 'input[formcontrolname="reference"]', ' BDO-1002 ');
    buttonNamed(root, 'Record payment').click();
    await settle(fixture);

    expect(payClaim).toHaveBeenCalledOnce();
    const [id, claimId, payment, version, requestId] = payClaim.mock.calls[0]!;
    expect([id, claimId, version]).toEqual(['s1', 'c1', 4]);
    expect(payment).toEqual(expect.objectContaining({ amountMinor: 10_000_000, method: 'BankTransfer', reference: 'BDO-1002', note: null }));
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved).toHaveBeenCalledWith(updated);
  });

  it('releases retention when it is not for a claim', async () => {
    const releaseRetention = stub(() => of(subcontract({ version: 5 })));
    const { fixture, root } = await paymentDialog({ target: null, api: { releaseRetention } });

    expect(text(root, 'dialog h2')).toBe('Release retention');
    expect(text(root, '.stack > p')).toContain('₱28,000.00 of retention is still held.');
    buttonNamed(root, 'Record payment').click();
    await settle(fixture);

    expect(releaseRetention).toHaveBeenCalledWith('s1', expect.objectContaining({ amountMinor: 2_800_000 }), 4, expect.any(String));
  });

  it('puts the server’s reason on the amount field and keeps the dialog open', async () => {
    const payClaim = stub(() => throwError(() => rejected('Too much.', { amountMinor: ['That is more than is still owed.'] })));
    const { fixture, root, saved } = await paymentDialog({ api: { payClaim } });

    buttonNamed(root, 'Record payment').click();
    await settle(fixture);

    expect(saved).not.toHaveBeenCalled();
    expect(text(root, '.field__error')).toContain('That is more than is still owed.');
  });

  it('does not record twice on a double tap', async () => {
    const payClaim = stub(() => new Observable<Subcontract>(() => undefined));
    const { fixture, root } = await paymentDialog({ api: { payClaim } });

    buttonNamed(root, 'Record payment').click();
    buttonNamed(root, 'Record payment').click();
    await settle(fixture);

    expect(payClaim).toHaveBeenCalledOnce();
  });
});
