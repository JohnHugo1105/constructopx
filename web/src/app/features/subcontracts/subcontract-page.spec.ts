import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, settle, stepsOf, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ruleViolation } from '../workforce/workforce.fixtures';
import { SubcontractPage } from './subcontract-page';
import { SubcontractsApi } from './subcontracts-api';
import {
  APPROVER,
  DRAFTER,
  READER,
  claim,
  draftClaim,
  payment,
  subcontract,
} from './subcontracts.fixtures';
import { Subcontract } from './subcontracts.models';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

async function open(
  current: Subcontract,
  permissions: readonly string[],
  api: Record<string, Mock<Call>> = {},
  wide = true,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'subcontracts/:id', component: SubcontractPage }],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SubcontractsApi, useValue: { get: stub(() => of(current)), ...api } },
      { provide: Viewport, useValue: { isTablet: signal(wide), isDesktop: signal(wide) } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions,
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/subcontracts/${current.id}`, SubcontractPage);
  await settle(harness.fixture);
  return { fixture: harness.fixture, root: harness.fixture.nativeElement as HTMLElement };
}

describe('SubcontractPage', () => {
  it('leads with how much is certified and what is owed, and shows a reader no buttons', async () => {
    const { fixture, root } = await open(subcontract(), READER);

    expect(text(root, 'h1')).toBe('Electrical works');
    expect(text(root, '.page-header__description')).toBe(
      'SC-0001, Dela Cruz Electrical, for Riverside Residences',
    );
    expect(text(root, '.verdict app-status-chip')).toBe('Awarded');
    expect(text(root, '.verdict .cluster .text-muted')).toBe('25% certified');
    expect(root.querySelector('.verdict [role="img"]')!.getAttribute('aria-label')).toBe(
      '₱250,000.00 certified of ₱1,000,000.00, before VAT.',
    );
    expect(texts(root, '.verdict .key li')).toEqual(['Certified₱250K', 'Still to claim₱750K']);
    // The amount to act on is the one that stands out.
    expect(text(root, '.verdict .sum-list__total')).toBe('Owed on certified claims₱247,000.00');
    expect(texts(root, '.verdict .sum-list > div')).toEqual([
      'Owed on certified claims₱247,000.00',
      'Retention held until completion₱28,000.00',
    ]);
    expect(await stepsOf(fixture)).toEqual([]);
    expect(root.querySelectorAll('app-claim-row button')).toHaveLength(0);
  });

  it('shows how a claim comes to what is paid, and how far it is paid', async () => {
    const { root } = await open(
      subcontract({ claims: [claim({ paidMinor: 10_000_000, outstandingMinor: 14_700_000 })] }),
      READER,
    );
    const row = root.querySelector('app-claim-row')!;

    expect(text(row, '.list-row__title')).toBe('Claim 1');
    expect(text(row, '.list-row__sub')).toBe('1 Oct 2026, work up to 30 Sep 2026');
    expect(text(row, '.list-row__end b')).toBe('₱147,000.00');
    expect(text(row, '.list-row__note')).toBe('still owed');
    expect(texts(row, '.amount')).toEqual([
      '₱280,000.00',
      '-₱28,000.00',
      '-₱5,000.00',
      '₱247,000.00',
      '-₱100,000.00',
      '₱147,000.00',
    ]);
    expect(buttonNamed(row, "See it in the project's costs").getAttribute('href')).toBe(
      '/projects/p1/costs',
    );
  });

  it('says where the certified work is counted in the budget, or that it is not placed', async () => {
    const terms = (root: HTMLElement) =>
      texts(root, '[aria-labelledby="subcontract-details"] .sum-list > div');
    const placed = await open(subcontract(), READER);
    expect(terms(placed.root)).toContain('Counted underCast-In-Place Concrete');
    TestBed.resetTestingModule();

    const unplaced = await open(subcontract({ wbsCode: null, workItem: null }), READER);
    expect(terms(unplaced.root)).toContain('Counted underNo division yet');
  });

  it('says a draft counts for nothing yet, and leads an approver to award it', async () => {
    const { fixture, root } = await open(
      subcontract({ status: 'Draft', claims: [], certifiedWorkMinor: 0, outstandingMinor: 0 }),
      APPROVER,
    );

    expect(text(root, '.verdict__amount')).toBe('₱1,000,000.00');
    expect(text(root, '.verdict__amount + p')).toBe(
      'Contract sum, before VAT. Nothing counts in the project until it is awarded.',
    );
    expect(root.querySelector('app-ruler')).toBeNull();
    expect(await stepsOf(fixture)).toEqual(['Award subcontract']);
  });

  it('says a cancelled subcontract does not count, and why it was cancelled', async () => {
    const { fixture, root } = await open(
      subcontract({
        status: 'Cancelled',
        claims: [],
        certifiedWorkMinor: 0,
        outstandingMinor: 0,
        cancelReason: 'Given to another subcontractor.',
      }),
      APPROVER,
    );

    expect(text(root, '.verdict__amount + p')).toBe(
      'Contract sum, before VAT. It was cancelled, so it does not count in the project.',
    );
    expect(text(root, '.verdict__reason')).toBe('Reason: Given to another subcontractor.');
    expect(await stepsOf(fixture)).toEqual([]);
  });

  it('keeps the next step in reach at the bottom of a phone', async () => {
    const { fixture, root } = await open(subcontract(), APPROVER, {}, false);

    expect(root.querySelector('.verdict__steps')).toBeNull();
    expect(text(root, '.action-bar .btn--primary')).toBe('Record payment for claim 1');
    expect(await stepsOf(fixture)).toEqual([
      'Record payment for claim 1',
      'Record variation',
      'Mark completed',
    ]);
  });

  it('lets an approver certify the open draft, saying what it posts, and shows the answer', async () => {
    const withDraft = subcontract({ claims: [draftClaim(), claim()], version: 5 });
    const certified = subcontract({
      claims: [claim({ id: 'c2', claimNumber: 2 }), claim()],
      version: 6,
    });
    const certifyClaim = stub(() => of(certified));
    const { fixture, root } = await open(withDraft, APPROVER, { certifyClaim });

    buttonNamed(root, 'Certify claim').click();
    await settle(fixture);
    expect(document.body.textContent).toContain(
      "Certifying posts ₱392,000.00 with VAT to the project's cost and makes ₱345,800.00 payable to Dela Cruz Electrical.",
    );
    const confirm = Array.from(document.querySelectorAll<HTMLButtonElement>('dialog button')).find(
      (button) => button.textContent?.trim() === 'Certify claim',
    )!;
    confirm.click();
    await settle(fixture);

    expect(certifyClaim).toHaveBeenCalledWith('s1', 'c2', 5);
    expect(texts(root, 'app-claim-row .list-row__title')).toEqual(['Claim 2', 'Claim 1']);
  });

  it('keeps a refusal in the dialog in the server’s words', async () => {
    const certifyClaim = stub(() =>
      throwError(() => ruleViolation('Open the claim and save it again to bring it up to date.')),
    );
    const { fixture, root } = await open(
      subcontract({ claims: [draftClaim(), claim()] }),
      APPROVER,
      { certifyClaim },
    );

    buttonNamed(root, 'Certify claim').click();
    await settle(fixture);
    Array.from(document.querySelectorAll<HTMLButtonElement>('dialog button'))
      .find((button) => button.textContent?.trim() === 'Certify claim')!
      .click();
    await settle(fixture);

    expect(document.querySelector('dialog')?.textContent).toContain(
      'Open the claim and save it again',
    );
  });

  it('gives a drafter a new claim and the draft edit, never money steps', async () => {
    const { fixture, root } = await open(subcontract(), DRAFTER);

    // An awarded subcontract's variations and cancellation belong to approvers.
    expect(await stepsOf(fixture)).toEqual(['New claim']);
    expect(root.textContent).not.toContain('Record payment');
    expect(root.textContent).not.toContain('Void claim');
  });

  it('offers paying the oldest owed claim once, as the primary step', async () => {
    const { root } = await open(subcontract(), APPROVER);

    expect(texts(root, '.verdict__steps .btn--primary')).toEqual(['Record payment for claim 1']);
    expect(texts(root, 'app-claim-row button')).toEqual(['Void claim']);
  });

  it('shows what was paid and released, never zero tiles, once everything is settled', async () => {
    const settled = subcontract({
      status: 'Completed',
      outstandingMinor: 0,
      paidOnClaimsMinor: 24_700_000,
      retentionBalanceMinor: 0,
      retentionReleasedMinor: 2_800_000,
      claims: [claim({ outstandingMinor: 0, paidMinor: 24_700_000 })],
    });
    const { root } = await open(settled, READER);

    expect(texts(root, '.verdict .sum-list > div')).toEqual([
      'Paid on certified claims₱247,000.00',
      'Retention released₱28,000.00',
    ]);
    expect(text(root, 'app-claim-row .list-row__note')).toBe('paid');
  });

  it('keeps a voided payment on record with its reason, and offers voiding the others to an approver', async () => {
    const { root } = await open(
      subcontract({
        payments: [
          payment(),
          payment({ id: 'pay-2', status: 'Voided', voidReason: 'Wrong account', reference: null }),
        ],
      }),
      APPROVER,
    );
    const rows = Array.from(root.querySelectorAll('[aria-labelledby="payments-heading"] li'));

    expect(text(rows[0]!, '.list-row__sub')).toBe('5 Oct 2026, Bank transfer, BDO-1001');
    expect(texts(rows[0]!, 'button')).toEqual(['Void payment']);
    expect(text(rows[1]!, '.list-row__title')).toBe('Claim 1, voided');
    expect(texts(rows[1]!, '.list-row__sub').at(-1)).toBe('Reason: Wrong account');
    expect(texts(rows[1]!, 'button')).toEqual([]);
  });

  it('is read-only on an archived project and says why', async () => {
    const { fixture, root } = await open(subcontract({ projectArchived: true }), [
      ...DRAFTER,
      ...APPROVER,
    ]);

    expect(text(root, '.waiting')).toBe(
      'This project is archived, so its subcontracts can be read but not changed.',
    );
    expect(await stepsOf(fixture)).toEqual([]);
  });
});
