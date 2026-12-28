import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, openMore, settle, stepsOf, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { OrderPage } from './order-page';
import { PurchasingApi } from './purchasing-api';
import {
  approvedOrder,
  orderFit,
  orderFixture,
  orderLine,
  receiptFixture,
} from './purchasing.fixtures';
import { PurchaseOrder } from './purchasing.models';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

async function open(
  order: PurchaseOrder,
  permissions: readonly string[] | null = null,
  api: Record<string, Mock<Call>> = {},
) {
  const getOrder = stub(() => of(order));
  const budgetFit = stub(() => of(orderFit()));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'purchasing/orders/:id', component: OrderPage },
          { path: 'purchasing', component: Blank },
          { path: 'projects/:id', component: Blank },
          { path: 'purchasing/orders/:id/edit', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PurchasingApi, useValue: { getOrder, budgetFit, ...api } },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    permissions ? { permissions } : {},
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/purchasing/orders/${order.id}`, OrderPage);
  await settle(harness.fixture);
  return {
    harness,
    fixture: harness.fixture,
    root: harness.fixture.nativeElement as HTMLElement,
    getOrder,
    budgetFit,
  };
}

const READER = [Permission.purchasingRead, Permission.projectsRead, Permission.costsRead];
const primary = (root: HTMLElement) => texts(root, '.verdict__steps .btn--primary');

// The words count days ("8 days late"), so the day is held still. Timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T04:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('OrderPage', () => {
  it('is named by what it buys, with the number, the supplier and the project under it', async () => {
    const { root } = await open(
      orderFixture({ lines: [orderLine(), orderLine({ id: 'line-2', description: 'Tie wire' })] }),
    );

    expect(text(root, 'h1')).toBe('Rebar 16 mm and 1 more');
    expect(text(root, '.page-header__description')).toBe(
      'PO-0001 from Visayas Steel Trading, for Riverside Residences',
    );
    expect(text(root, '.verdict__amount')).toBe('₱5,000.00');
  });

  it('leads a draft with Approve for someone who may approve, with edit and cancel quieter', async () => {
    const { root, fixture } = await open(orderFixture());

    expect(primary(root)).toEqual(['Approve this order']);
    expect(await stepsOf(fixture)).toEqual(['Approve this order', 'Edit draft', 'Cancel order']);
    expect(text(root, '.verdict app-status-chip')).toBe('Draft');
    expect(text(root, '.verdict')).toContain(
      'Not approved yet, so it does not count in the project.',
    );
  });

  it('shows no step at all to someone who may only read orders', async () => {
    const { root, fixture } = await open(orderFixture(), READER);

    expect(await stepsOf(fixture)).toEqual([]);
    expect(root.textContent).toContain('Order details');
  });

  it('shows the cost engineer who drafts but does not approve an edit link and no Approve', async () => {
    const { fixture } = await open(orderFixture(), [...READER, Permission.purchasingManage]);

    expect(await stepsOf(fixture)).toEqual(['Edit draft']);
  });

  it('shows what the server says is allowed: an approved order can be closed, and one with bills cannot be cancelled', async () => {
    const { fixture } = await open(
      approvedOrder({ canCancel: false, invoiceCount: 1, canReceive: false }),
    );

    expect(await stepsOf(fixture)).toEqual(['Record the bill', 'Close order']);
  });

  it('offers to record the bill of an approved order, leading to the project’s costs with the order named', async () => {
    const { root } = await open(approvedOrder({ canReceive: false }));

    expect(primary(root)).toEqual(['Record the bill']);
    expect(buttonNamed(root, 'Record the bill').getAttribute('href')).toContain(
      '/costs?recordInvoiceFor=',
    );
  });

  it('shows the lines with what has been billed against each, and an overrun in plain words', async () => {
    const { root } = await open(
      approvedOrder({
        invoiceCount: 2,
        invoicedGrossMinor: 600_000,
        committedGrossMinor: 0,
        lines: [
          orderLine({
            invoicedGrossMinor: 600_000,
            remainingGrossMinor: 0,
            overByGrossMinor: 100_000,
          }),
        ],
        invoices: [
          {
            costEntryId: 'c1',
            purchaseOrderLineId: 'line-1',
            lineNumber: 1,
            entryDate: '2026-10-25',
            sourceDealer: 'Visayas Steel Trading',
            invoiceNumber: 'VST-1',
            description: 'Rebar',
            netMinor: 600_000,
            grossMinor: 600_000,
          },
        ],
      }),
    );

    expect(text(root, '.line .list-row__sub')).toBe('10 pc at ₱500.00');
    expect(text(root, '.line__over')).toBe('Over by ₱1,000.00');
    expect(texts(root, '.totals > div').slice(-2)).toEqual([
      'Billed so far₱6,000.00',
      'Ordered, not billed₱0.00',
    ]);
    const bills = root.querySelector('[aria-labelledby="order-invoices"]')!;
    expect(text(bills, 'h2')).toBe('Supplier bills for this order');
    expect(text(bills, '.list-row__title')).toBe('VST-1, Visayas Steel Trading');
    // One line on the order, so the bill does not repeat which line it is for.
    expect(text(bills, '.list-row__sub')).toBe('25 Oct 2026');
    expect(text(root, '.panel__foot')).toBe("Showing the newest 1. 1 more is in the project's Costs.");
  });

  it('asks before approving, saying what it does to the project, then approves with the version it opened', async () => {
    const approveOrder = stub(() => of(approvedOrder({ version: 1 })));
    const { harness, root } = await open(orderFixture({ version: 4 }), null, { approveOrder });

    buttonNamed(root, 'Approve this order').click();
    await settle(harness.fixture);
    const dialog = root.querySelector<HTMLElement>('app-confirm-dialog')!;
    expect(dialog.textContent).toContain('Approve this order?');
    expect(dialog.textContent).toContain(
      'Approving PO-0001 locks its lines, and ₱5,000.00 counts as ordered in the project',
    );
    buttonNamed(dialog, 'Approve this order').click();
    await settle(harness.fixture);

    expect(approveOrder).toHaveBeenCalledWith('order-1', 4);
    expect(text(root, '.verdict app-status-chip')).toBe('Approved');
  });

  it('says why nothing can change on an archived project', async () => {
    const { root, fixture, budgetFit } = await open(
      orderFixture({ projectArchived: true, canEdit: false, canApprove: false, canCancel: false }),
    );

    expect(text(root, 'app-alert')).toContain('Restore the project');
    expect(await stepsOf(fixture)).toEqual([]);
    // Nothing is left to decide, so nothing is checked.
    expect(budgetFit).not.toHaveBeenCalled();
  });

  it('shows the reason a cancelled order was called off', async () => {
    const { root } = await open(
      orderFixture({
        status: 'Cancelled',
        cancelReason: 'Re-tender',
        cancelledByName: 'Ana',
        cancelledAtUtc: '2026-10-22T01:00:00Z',
        canEdit: false,
        canApprove: false,
        canCancel: false,
      }),
    );

    expect(text(root, '.verdict__reason')).toBe('Reason: Re-tender');
    expect(text(root, '.history')).toContain('Cancelled by Ana');
  });

  describe('the budget check', () => {
    it('tells the person who decides whether a draft fits, beside the decision', async () => {
      const { root, budgetFit } = await open(orderFixture());

      expect(budgetFit).toHaveBeenCalledWith('order-1');
      expect(texts(root, 'app-order-fit .fact__title')).toEqual([
        'It fits. Finishes keeps ₱165K of its ₱900K',
      ]);
      expect(root.querySelector('app-order-fit app-ruler')).not.toBeNull();
    });

    it('is not asked for by somebody who may not see costs, nor once the order is approved', async () => {
      const buyer = await open(orderFixture(), [
        Permission.purchasingRead,
        Permission.purchasingApprove,
      ]);
      expect(buyer.budgetFit).not.toHaveBeenCalled();
      expect(buyer.root.querySelector('app-order-fit')).toBeNull();
      expect(primary(buyer.root)).toEqual(['Approve this order']);
      TestBed.resetTestingModule();

      const approved = await open(approvedOrder());
      expect(approved.budgetFit).not.toHaveBeenCalled();
    });

    it('never stands in the way: when it cannot be read the order can still be approved, and it can be tried again', async () => {
      const failure = new ApiError({ status: 500, title: 'Something went wrong', detail: 'Try again.' });
      const budgetFit = stub(() => throwError(() => failure));
      const { harness, root } = await open(orderFixture(), null, { budgetFit });

      expect(text(root, 'app-order-fit .fact__title')).toBe(
        "The budget check isn't available right now",
      );
      expect(text(root, 'app-order-fit')).toContain('You can still decide from the order itself.');
      expect(primary(root)).toEqual(['Approve this order']);

      budgetFit.mockImplementation(() => of(orderFit()));
      buttonNamed(root, 'Try again').click();
      await settle(harness.fixture);
      expect(text(root, 'app-order-fit .fact__title')).toContain('It fits.');
    });
  });

  describe('deliveries', () => {
    const PARTLY = approvedOrder({
      deliveryState: 'PartlyReceived',
      receiptCount: 2,
      receipts: [
        receiptFixture({
          id: 'receipt-2',
          receivedDate: '2026-10-30',
          deliveryReceiptNumber: null,
          note: 'Gate 2',
          version: 3,
        }),
        receiptFixture({
          id: 'receipt-1',
          status: 'Void',
          canVoid: false,
          voidedByName: 'Alma Accountant',
          voidedAtUtc: '2026-10-29T03:00:00Z',
          voidReason: 'Counted the wrong truck',
        }),
      ],
      lines: [
        orderLine({
          receivedQuantity: 4,
          toReceiveQuantity: 6,
          invoicedGrossMinor: 200_000,
          remainingGrossMinor: 300_000,
        }),
      ],
    });

    it('leads an approved order that still has something to receive with Record delivery, quieter steps after it', async () => {
      const { root, fixture } = await open(approvedOrder());

      expect(primary(root)).toEqual(['Record delivery']);
      expect(await stepsOf(fixture)).toEqual([
        'Record delivery',
        'Record the bill',
        'Close order',
        'Cancel order',
      ]);
    });

    it('offers no delivery to someone who may not receive, and none when the server says nothing is left or the project is archived', async () => {
      const reader = await open(approvedOrder(), [...READER, Permission.purchasingApprove]);
      expect(await stepsOf(reader.fixture)).toEqual(['Close order', 'Cancel order']);
      TestBed.resetTestingModule();

      const complete = await open(approvedOrder({ canReceive: false }));
      expect(await stepsOf(complete.fixture)).toEqual([
        'Record the bill',
        'Close order',
        'Cancel order',
      ]);
      TestBed.resetTestingModule();

      const archived = await open(
        approvedOrder({
          canReceive: false,
          projectArchived: true,
          canClose: false,
          canCancel: false,
        }),
      );
      expect(await stepsOf(archived.fixture)).toEqual([]);
    });

    it('says a delivery is late, beside the state of the order and beside its date', async () => {
      const { root } = await open(approvedOrder({ expectedDate: '2026-10-30' }));

      expect(texts(root, '.verdict app-status-chip')).toEqual(['Approved', 'Late']);
      expect(text(root, '[aria-labelledby="order-details"]')).toContain('30 Oct 2026, 3 days late');
      // Nothing has been recorded, so there is no list of deliveries to show.
      expect(root.querySelector('[aria-labelledby="order-deliveries"]')).toBeNull();
    });

    it('shows nothing about deliveries until one has been recorded', async () => {
      const { root } = await open(approvedOrder());

      expect(root.querySelector('[aria-labelledby="order-deliveries"]')).toBeNull();
      expect(root.querySelector('.line__flow')).toBeNull();
      expect(texts(root, '.verdict app-status-chip')).toEqual(['Approved']);
    });

    it('lists the deliveries, newest first, a voided one muted with who voided it and why', async () => {
      const { root } = await open(PARTLY);

      expect(texts(root, '.verdict app-status-chip')).toEqual(['Approved', 'Partly delivered']);
      const rows = root.querySelectorAll<HTMLElement>('[aria-labelledby="order-deliveries"] .line');
      expect(rows).toHaveLength(2);
      expect(text(rows[0]!, '.list-row__title')).toBe('30 Oct 2026');
      expect(text(rows[0]!, '.list-row__text')).toContain('4 pc Rebar 16 mm');
      expect(text(rows[0]!, '.list-row__text')).toContain('Gate 2');
      expect(text(rows[0]!, '.list-row__text')).toContain('Recorded by Wally Warehouse');
      expect(text(rows[1]!, '.list-row__title')).toBe('28 Oct 2026, DR-0012 Voided');
      expect(rows[1]!.classList).toContain('line--void');
      expect(text(rows[1]!, '.list-row__text')).toContain('Voided by Alma Accountant');
      expect(text(rows[1]!, '.list-row__text')).toContain('Counted the wrong truck');
      // Only a delivery that still stands can be voided.
      expect(texts(rows[0]!, 'button')).toEqual(['Void delivery']);
      expect(rows[1]!.querySelector('button')).toBeNull();
    });

    it('says how much of the line has arrived and been billed once something has arrived', async () => {
      const { root } = await open(PARTLY);

      expect(text(root, '.line__flow')).toBe('4 of 10 pc delivered, ₱2,000.00 billed');
      expect(root.querySelector('.line__ahead')).toBeNull();
    });

    it('says a bill ran ahead of delivery only on the line it applies to, and that the bill stands', async () => {
      const { root } = await open(
        approvedOrder({
          lines: [
            orderLine({
              invoicedGrossMinor: 300_000,
              remainingGrossMinor: 200_000,
              invoicedAheadOfDelivery: true,
              receivedValueGrossMinor: 0,
            }),
            orderLine({ id: 'line-2', lineNumber: 2, description: 'Tie wire' }),
          ],
        }),
      );

      expect(texts(root, '.line__ahead')).toEqual([
        'Billed ahead of delivery: ₱3,000.00 billed for ₱0.00 delivered so far. The bill stands.',
      ]);
    });

    it('voids a delivery with a reason and the version it opened, then shows the order again', async () => {
      const voidDelivery = stub(() => of(approvedOrder()));
      const { harness, root, getOrder } = await open(PARTLY, null, { voidDelivery });

      buttonNamed(root, 'Void delivery').click();
      await settle(harness.fixture);
      const dialog = root.querySelector<HTMLElement>('app-reason-dialog')!;
      expect(dialog.textContent).toContain('Void this delivery?');
      type(dialog, 'textarea', 'Counted the wrong truck');
      dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      await settle(harness.fixture);

      expect(voidDelivery).toHaveBeenCalledWith(
        'order-1',
        'receipt-2',
        'Counted the wrong truck',
        3,
      );
      expect(getOrder).toHaveBeenCalledTimes(2);
    });

    it('records a delivery from the dialog and shows the order the server sends back, without asking for it again', async () => {
      const recordDelivery = stub(() => of({ ...PARTLY, version: 9 }));
      const { harness, root, getOrder } = await open(approvedOrder(), null, { recordDelivery });

      buttonNamed(root, 'Record delivery').click();
      await settle(harness.fixture);
      const dialog = root.querySelector<HTMLElement>('app-record-delivery-dialog')!;
      expect(dialog.textContent).toContain('Record a delivery');
      buttonNamed(dialog, 'Receive all').click();
      await settle(harness.fixture);
      dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      await settle(harness.fixture);

      expect(recordDelivery).toHaveBeenCalledWith(
        'order-1',
        expect.objectContaining({ lines: [{ purchaseOrderLineId: 'line-1', quantity: 10 }] }),
        expect.any(String),
      );
      expect(getOrder).toHaveBeenCalledTimes(1);
      expect(root.querySelector('[aria-labelledby="order-deliveries"]')).not.toBeNull();
      expect(root.querySelector('app-record-delivery-dialog')).toBeNull();
    });
  });

  it('cancels from behind "More", with a reason and the version it opened', async () => {
    const cancelOrder = stub(() => of(orderFixture({ status: 'Cancelled' })));
    const { harness, root, fixture } = await open(orderFixture({ version: 2 }), null, {
      cancelOrder,
    });

    buttonNamed(await openMore(fixture), 'Cancel order').click();
    await settle(harness.fixture);
    const dialog = root.querySelector<HTMLElement>('app-reason-dialog')!;
    expect(dialog.textContent).toContain('The draft stays on record and is called off.');
    type(dialog, 'textarea', 'Re-tender');
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await settle(harness.fixture);

    expect(cancelOrder).toHaveBeenCalledWith('order-1', 'Re-tender', 2);
  });
});
