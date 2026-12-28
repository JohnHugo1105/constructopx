import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { PageTitleState } from '../../core/layout/page-title-state';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, openMore, settle, stepsOf, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ruleViolation } from '../workforce/workforce.fixtures';
import { BillPage } from './bill-page';
import { BillingApi } from './billing-api';
import { WITH_ADVANCE, advanceBill, bill, issuedBill } from './billing.fixtures';
import { Bill } from './billing.models';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const READER = [Permission.projectsRead, Permission.billingRead];
const PREPARER = [...READER, Permission.billingManage];
const APPROVER = [...PREPARER, Permission.billingApprove];

async function open(
  current: Bill,
  permissions: readonly string[],
  api: Record<string, Mock<Call>> = {},
) {
  const get = stub(() => of(current));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'billing/bills/:id', component: BillPage }],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: BillingApi, useValue: { get, ...api } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions,
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/billing/bills/${current.id}`, BillPage);
  await settle(harness.fixture);
  return { fixture: harness.fixture, root: harness.fixture.nativeElement as HTMLElement };
}

/** The bill's sum as a person reads it: each line's name, its note and its amount. */
const sum = (root: HTMLElement) => texts(root, 'app-waterfall .step');

describe('BillPage', () => {
  it('shows a down payment bill as its share of the contract price, nothing withheld', async () => {
    const { root } = await open(advanceBill(), READER);

    expect(text(root, '.verdict .cluster')).toBe('Draft Down payment');
    expect(text(root, '.verdict__amount')).toBe('₱1,680,000.00');
    expect(sum(root)).toEqual([
      'Down payment 15% of the contract price₱1,680,000.00',
      'The client pays ₱1,680,000.00',
    ]);
    // Nothing was worked for it yet, so no line explains where the amount comes from.
    expect(root.querySelector('.rows__note')).toBeNull();
  });

  it('adds the VAT withheld and the down payment recovered to a progress bill’s breakdown', async () => {
    const { root } = await open(bill({ ...WITH_ADVANCE }), READER);

    expect(sum(root).slice(-3)).toEqual([
      'VAT withheld 5% of the amount before VAT-₱150,000.00',
      'Down payment recovered -₱504,000.00',
      'The client pays ₱2,310,000.00',
    ]);
  });

  it('shows a draft’s breakdown from the server and lets an approver issue it', async () => {
    const issue = stub(() => of(issuedBill()));
    const { root, fixture } = await open(bill(), APPROVER, { issue });

    expect(TestBed.inject(PageTitleState).title()).toBe('Draft bill');
    expect(await stepsOf(fixture)).toEqual(['Issue bill', 'Change draft', 'Discard draft']);
    expect(sum(root)).toEqual([
      'Work in this bill ₱3,360,000.00',
      'Retention 10%, held by the client-₱336,000.00',
      'Tax withheld 2% of the amount before VAT-₱60,000.00',
      'The client pays ₱2,964,000.00',
    ]);
    expect(text(root, '.rows__note')).toBe(
      '₱5,600,000.00 of work is done to date and ₱2,240,000.00 of it was billed before. This bill includes ₱360,000.00 of VAT (12%).',
    );
    expect(text(root, '.verdict')).toContain('Not issued yet. It is due 30 Nov 2026');

    buttonNamed(root, 'Issue bill').click();
    await settle(fixture);

    expect(issue).toHaveBeenCalledWith('b2', 1);
    expect(TestBed.inject(PageTitleState).title()).toBe('BILL-0002');
    // What is still owed leads, and the sum goes on to it.
    expect(text(root, '.verdict')).toContain('Still to collect');
    expect(text(root, '.verdict__amount')).toBe('₱2,864,000.00');
    expect(text(root, '.verdict')).toContain('Due 30 Nov 2026.');
    expect(sum(root).slice(-3)).toEqual([
      'The client pays ₱2,964,000.00',
      'Paid so far -₱100,000.00',
      'Still to collect ₱2,864,000.00',
    ]);
  });

  it('tells a preparer who issues bills, and holds back a draft another bill made out of date', async () => {
    const preparer = await open(bill(), PREPARER);
    expect(await stepsOf(preparer.fixture)).toEqual(['Change draft', 'Discard draft']);
    expect(text(preparer.root, 'app-alert .alert__title')).toBe('An accountant issues bills');
    TestBed.resetTestingModule();

    const stale = await open(bill({ isStale: true }), APPROVER);
    expect(await stepsOf(stale.fixture)).toEqual(['Change draft', 'Discard draft']);
    expect(text(stale.root, 'app-alert .alert__title')).toBe('This draft is out of date');
    expect(text(stale.root, 'app-alert')).toContain('Another bill was issued or voided');
  });

  it('holds back a down payment draft the contract price or the terms made out of date', async () => {
    const { root, fixture } = await open(advanceBill({ status: 'Draft', isStale: true }), APPROVER);

    expect(await stepsOf(fixture)).toEqual(['Change draft', 'Discard draft']);
    expect(text(root, 'app-alert .alert__title')).toBe('This draft is out of date');
    expect(text(root, 'app-alert')).toContain(
      'The contract price or the down payment in the billing terms changed after it was prepared.',
    );
  });

  it('offers only discarding a down payment draft once a progress bill is issued, and says why', async () => {
    const { root, fixture } = await open(
      advanceBill({ status: 'Draft', isStale: true, canOnlyBeDiscarded: true }),
      APPROVER,
    );

    expect(await stepsOf(fixture)).toEqual(['Discard draft']);
    expect(root.querySelector('app-alert')).toBeNull();
    expect(text(root, '.verdict .leftover')).toBe(
      'A progress bill has been issued, so this down payment can no longer be billed. Discard this draft.',
    );
  });

  it('shows the refusal in plain words when issuing fails', async () => {
    const issue = stub(() =>
      throwError(() =>
        ruleViolation('Another bill was issued or voided after this draft was prepared.'),
      ),
    );
    const { root, fixture } = await open(bill(), APPROVER, { issue });

    buttonNamed(root, 'Issue bill').click();
    await settle(fixture);

    expect(text(root, 'app-api-error-alert')).toContain(
      'Another bill was issued or voided after this draft was prepared.',
    );
  });

  it('offers recording a payment while something is owed, and voiding a payment to an approver', async () => {
    const recordPayment = stub(() =>
      of(issuedBill({ paidMinor: 296_400_000, outstandingMinor: 0 })),
    );
    const { root, fixture } = await open(issuedBill(), APPROVER, { recordPayment });

    expect(await stepsOf(fixture)).toEqual(['Record payment']);
    expect(text(root, '.payment .list-row__title')).toBe('1 Nov 2026');
    expect(text(root, '.payment .list-row__sub')).toBe('Cheque, Cheque 004512');
    expect(text(root, '.payment .list-row__end')).toBe('₱100,000.00');
    expect(texts(root, '.payment button')).toEqual(['Void payment']);

    buttonNamed(root, 'Record payment').click();
    await settle(fixture);
    const dialog = document.querySelector('app-payment-dialog')!;
    // The amount starts empty so a part payment is never a deleted default; Pay in full fills what is owed.
    expect((dialog.querySelector('app-money-input input') as HTMLInputElement).value).toBe('');
    buttonNamed(dialog as HTMLElement, 'Pay in full').click();
    await settle(fixture);
    expect((dialog.querySelector('app-money-input input') as HTMLInputElement).value).toBe(
      '2,864,000.00',
    );
    type(dialog, 'input[formcontrolname="reference"]', 'BDO 7781');
    (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await settle(fixture);

    expect(recordPayment).toHaveBeenCalledWith(
      'b2',
      expect.objectContaining({
        amountMinor: 286_400_000,
        method: 'BankTransfer',
        reference: 'BDO 7781',
        version: 4,
      }),
    );
    expect(text(root, '.verdict app-status-chip')).toBe('Paid');
    expect(text(root, '.verdict')).toContain('Paid in full');
    expect(await stepsOf(fixture)).toEqual([]);
  });

  it('lets an approver void the latest bill with nothing paid on it, asking why', async () => {
    const voided = issuedBill({
      status: 'Void',
      paidMinor: 0,
      outstandingMinor: 0,
      payments: [],
      voidReason: 'Wrong period.',
      version: 5,
    });
    const voidCall = stub(() => of(voided));
    const { root, fixture } = await open(
      issuedBill({ paidMinor: 0, outstandingMinor: 296_400_000, payments: [] }),
      APPROVER,
      {
        void: voidCall,
      },
    );

    expect(await stepsOf(fixture)).toEqual(['Record payment', 'Void bill']);
    buttonNamed(await openMore(fixture), 'Void bill').click();
    await settle(fixture);
    const dialog = document.querySelector('app-reason-dialog')!;
    type(dialog, 'textarea', 'Wrong period');
    (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await settle(fixture);

    expect(voidCall).toHaveBeenCalledWith('b2', 'Wrong period', 4);
    expect(text(root, '.verdict')).toContain(
      'This bill was voided. It no longer counts in what the client owes.',
    );
    expect(text(root, '.verdict__reason')).toBe('Reason: Wrong period.');
    expect(await stepsOf(fixture)).toEqual([]);
  });

  it('shows the figures only to a person who may read', async () => {
    const { root, fixture } = await open(issuedBill(), READER);
    expect(await stepsOf(fixture)).toEqual([]);
    expect(root.querySelectorAll('.payment button').length).toBe(0);
  });
});
