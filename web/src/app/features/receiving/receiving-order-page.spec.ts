import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { validationError } from '../workforce/workforce.fixtures';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, stepsOf, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ReceivingApi } from './receiving-api';
import { ReceivingOrderPage } from './receiving-order-page';
import {
  deliveryFixture,
  partlyDelivered,
  receivingLine,
  receivingOrder,
} from './receiving.fixtures';
import { ReceivingOrder } from './receiving.models';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

async function open(order: ReceivingOrder, api: Record<string, Mock<Call>> = {}) {
  const getOrder = stub(() => of(order));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'receiving/:id', component: ReceivingOrderPage },
          { path: 'receiving', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ReceivingApi, useValue: { getOrder, ...api } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    permissions: [Permission.projectsRead, Permission.receivingRecord],
    roles: ['WarehouseKeeper'],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/receiving/${order.id}`, ReceivingOrderPage);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, getOrder };
}

const PARTLY = partlyDelivered({
  deliveryCount: 2,
  deliveries: [
    deliveryFixture({ id: 'delivery-2', deliveryReceiptNumber: null, note: 'Gate 2', version: 3 }),
    deliveryFixture({
      id: 'delivery-1',
      receivedDate: '2026-10-27',
      status: 'Void',
      canVoid: false,
      voidedByName: 'Alma Accountant',
      voidedAtUtc: '2026-10-29T03:00:00Z',
    }),
  ],
});

// The words count days ("8 days late"), so the day is held still. Timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T04:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ReceivingOrderPage', () => {
  it('names the order by what is on it, and leads with what is still to come and one step', async () => {
    const { harness, root } = await open(receivingOrder());

    expect(text(root, 'h1')).toBe('Rebar 16 mm and 1 more');
    expect(text(root, '.page-header__description')).toBe('PO-0001, Visayas Steel Trading');
    expect(text(root, '.verdict app-status-chip')).toBe('Nothing delivered yet');
    expect(text(root, '.verdict__amount')).toBe('2 items still to come');
    expect(texts(root, '.verdict .text-muted')).toEqual([
      'Expected 5 Nov 2026, for Riverside Residences',
      'Supplier’s reference: QT-884',
    ]);
    expect(await stepsOf(harness.fixture)).toEqual(['Record delivery']);
    expect(buttonNamed(root, 'Record delivery').classList).toContain('btn--primary');
  });

  it('says an open order is late, and never says it of one that is closed', async () => {
    const late = await open(receivingOrder({ expectedDate: '2026-10-25' }));
    expect(text(late.root, '.verdict app-status-chip')).toBe('Late');
    expect(texts(late.root, '.verdict .text-muted')[0]).toBe(
      '8 days late, expected 25 Oct 2026, for Riverside Residences',
    );
    TestBed.resetTestingModule();

    const closed = await open(
      receivingOrder({ status: 'Closed', canRecord: false, expectedDate: '2026-10-25' }),
    );
    expect(closed.root.querySelector('.verdict app-status-chip')).toBeNull();
    expect(texts(closed.root, '.verdict .text-muted')[0]).toBe(
      'Expected 25 Oct 2026, for Riverside Residences',
    );
  });

  it('shows how much of each item is here and how much is still to come, in quantities', async () => {
    const { root } = await open(PARTLY);

    const items = root.querySelectorAll('[aria-labelledby="order-items"] .item');
    expect(items).toHaveLength(2);
    expect(text(items[0]!, '.item__name')).toBe('Rebar 16 mm');
    expect(text(items[0]!, '.item__left')).toBe('6 pc to come');
    expect(text(items[0]!, '.item__words')).toBe('4 of 10 pc here');
    expect(items[0]!.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe(
      'Rebar 16 mm: 4 pc here, 6 pc still to come.',
    );
    expect(text(items[1]!, '.item__left')).toBe('3 kg to come');
    expect(text(root, '.verdict app-status-chip')).toBe('Partly delivered');
  });

  it('shows no amount of money anywhere on the page', async () => {
    const { root } = await open(PARTLY);

    expect(root.textContent).not.toMatch(/₱|PHP|VAT|price|cost|total|invoice|committed/i);
  });

  it('says an item that has all arrived is settled, and offers no delivery when everything is in', async () => {
    const { harness, root } = await open(
      receivingOrder({
        deliveryState: 'FullyReceived',
        canRecord: false,
        lines: [receivingLine({ receivedQuantity: 10, remainingQuantity: 0 })],
      }),
    );

    expect(text(root, '.item__left--done')).toBe('All here');
    expect(text(root, '.verdict__amount')).toBe('Everything has arrived');
    expect(await stepsOf(harness.fixture)).toEqual([]);
    expect(text(root, '.verdict app-status-chip')).toBe('Delivered in full');
  });

  it('lists the deliveries, newest first, with a voided one marked and no reason shown', async () => {
    const { root } = await open(PARTLY);

    const rows = root.querySelectorAll('[aria-labelledby="order-deliveries"] .delivery');
    expect(rows).toHaveLength(2);
    expect(text(rows[0]!, '.list-row__title')).toBe('28 Oct 2026');
    expect(text(rows[0]!, '.list-row__text')).toContain('Gate 2');
    expect(text(rows[0]!, '.list-row__text')).toContain('4 pc Rebar 16 mm');
    expect(rows[0]!.querySelector('app-status-chip')).toBeNull();
    expect(text(rows[1]!, '.list-row__title')).toBe('27 Oct 2026, receipt DR-0012');
    expect(text(rows[1]!, 'app-status-chip')).toBe('Voided');
    expect(rows[1]!.classList).toContain('list-row--void');
    expect(text(rows[1]!, '.list-row__text')).toContain('Voided by Alma Accountant');
    expect(text(rows[1]!, '.list-row__text')).not.toContain('Reason');
    // Only a delivery that still stands can be voided.
    expect(texts(rows[0]!, 'button')).toEqual(['Void delivery']);
    expect(rows[1]!.querySelector('button')).toBeNull();
  });

  it('shows nothing about deliveries before any exists', async () => {
    const { root } = await open(receivingOrder());

    expect(root.querySelector('[aria-labelledby="order-deliveries"]')).toBeNull();
  });

  it('says in words why a draft, a closed or a cancelled order takes no delivery, and shows no action', async () => {
    for (const [status, words] of [
      ['Draft', 'has not approved this order yet'],
      ['Closed', 'This order is closed'],
      ['Cancelled', 'This order was cancelled'],
    ] as const) {
      const { harness, root } = await open(receivingOrder({ status, canRecord: false }));

      expect(text(root, 'app-alert')).toContain(words);
      expect(await stepsOf(harness.fixture)).toEqual([]);
      TestBed.resetTestingModule();
    }
  });

  it('says to ask the office when the project is archived', async () => {
    const { harness, root } = await open(receivingOrder({ canRecord: false }));

    expect(text(root, 'app-alert')).toContain('Ask the office to restore the project');
    expect(await stepsOf(harness.fixture)).toEqual([]);
  });

  it('says how many older deliveries are not listed', async () => {
    const one = await open(partlyDelivered({ deliveryCount: 2 }));
    expect(text(one.root, '.panel__foot')).toBe('Showing the newest 1. 1 older delivery is on record.');
    TestBed.resetTestingModule();

    const more = await open(partlyDelivered({ deliveryCount: 9 }));
    expect(text(more.root, '.panel__foot')).toBe('Showing the newest 1. 8 older deliveries are on record.');
  });

  it('voids a delivery with a reason and the version it opened, then shows the order again', async () => {
    const voidDelivery = stub(() => of(receivingOrder()));
    const { harness, root, getOrder } = await open(PARTLY, { voidDelivery });

    buttonNamed(root, 'Void delivery').click();
    await settle(harness.fixture);
    expect(document.body.textContent).toContain('Void this delivery?');
    const dialog = document.querySelector('app-reason-dialog')!;
    type(dialog, 'textarea', 'Counted the wrong truck');
    (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await settle(harness.fixture);

    expect(voidDelivery).toHaveBeenCalledWith(
      'order-1',
      'delivery-2',
      'Counted the wrong truck',
      3,
    );
    expect(getOrder).toHaveBeenCalledTimes(2);
  });

  it('records a delivery from the dialog and shows the order the server sends back, without asking for it again', async () => {
    const recordDelivery = stub(() => of({ ...PARTLY, version: 9 }));
    const { harness, root, getOrder } = await open(receivingOrder(), { recordDelivery });

    buttonNamed(root, 'Record delivery').click();
    await settle(harness.fixture);
    expect(document.body.textContent).toContain('What the supplier brought for PO-0001');
    buttonNamed(document.body, 'Receive all').click();
    await settle(harness.fixture);
    const submit = document.querySelector<HTMLButtonElement>(
      'app-receive-delivery-dialog button[type="submit"]',
    )!;
    submit.click();
    await settle(harness.fixture);

    expect(recordDelivery).toHaveBeenCalledWith(
      'order-1',
      expect.objectContaining({
        lines: [
          { purchaseOrderLineId: 'line-1', quantity: 10 },
          { purchaseOrderLineId: 'line-2', quantity: 3 },
        ],
      }),
      expect.any(String),
    );
    expect(getOrder).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[aria-labelledby="order-deliveries"]')).not.toBeNull();
    expect(document.querySelector('app-receive-delivery-dialog')).toBeNull();
  });

  it('keeps the dialog open with what was typed when the server refuses the delivery', async () => {
    const recordDelivery = stub(() =>
      throwError(() =>
        validationError({ deliveryReceiptNumber: ['This delivery receipt is already recorded.'] }),
      ),
    );
    const { harness, root } = await open(receivingOrder(), { recordDelivery });

    buttonNamed(root, 'Record delivery').click();
    await settle(harness.fixture);
    const dialog = document.querySelector('app-receive-delivery-dialog')!;
    buttonNamed(dialog, 'Receive all').click();
    await settle(harness.fixture);
    type(dialog, 'input[formcontrolname="deliveryReceiptNumber"]', 'DR-0001');
    (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await settle(harness.fixture);

    expect(document.querySelector('app-receive-delivery-dialog')).not.toBeNull();
    expect(text(dialog, '.field__error')).toBe('This delivery receipt is already recorded.');
    expect(
      (dialog.querySelector('input[formcontrolname="deliveryReceiptNumber"]') as HTMLInputElement)
        .value,
    ).toBe('DR-0001');
  });

  it('says what happened when the order can’t be opened, with a way back', async () => {
    const getOrder = stub(() =>
      throwError(() => new ApiError({ status: 404, title: 'Not found', detail: 'We couldn’t find that order.' })),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'receiving/:id', component: ReceivingOrderPage },
            { path: 'receiving', component: Blank },
          ],
          withComponentInputBinding(),
        ),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ReceivingApi, useValue: { getOrder } },
      ],
    });
    await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/receiving/missing', ReceivingOrderPage);
    await settle(harness.fixture);
    const root = harness.fixture.nativeElement as HTMLElement;

    expect(root.querySelector('app-api-error-alert')).not.toBeNull();
    expect(buttonNamed(root, 'Back to deliveries').getAttribute('href')).toBe('/receiving');
  });
});
