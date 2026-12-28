import {
  ORDER_STATUS,
  aheadOfDeliveryNote,
  formatQuantity,
  invoicedSummary,
  kindLabel,
  lineFlow,
  listDeliveryChip,
  openLineLabel,
  presentStatus,
} from './purchasing-presentation';
import { OpenPurchaseOrderLine } from './purchasing.models';

const line: OpenPurchaseOrderLine = {
  lineId: 'line-1',
  orderId: 'order-1',
  orderNumber: 'PO-0003',
  lineNumber: 2,
  supplierName: 'Visayas Steel Trading',
  description: 'Rebar 16 mm',
  grossMinor: 500_000,
  remainingNetMinor: 300_000,
  remainingGrossMinor: 300_000,
};

describe('purchasing presentation', () => {
  it('names an order line in the choice list with what remains on it', () => {
    expect(openLineLabel(line, 'PHP')).toBe('PO-0003 line 2, Rebar 16 mm, ₱3,000.00 remaining');
    expect(openLineLabel({ ...line, remainingGrossMinor: 0 }, 'PHP')).toBe(
      'PO-0003 line 2, Rebar 16 mm, fully billed',
    );
  });

  it('says in plain words where a line stands against its bills', () => {
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 0, remainingGrossMinor: 500_000, overByGrossMinor: 0 },
        'PHP',
      ),
    ).toBe('Not billed yet');
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 200_000, remainingGrossMinor: 300_000, overByGrossMinor: 0 },
        'PHP',
      ),
    ).toBe('₱3,000.00 not billed yet');
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 500_000, remainingGrossMinor: 0, overByGrossMinor: 0 },
        'PHP',
      ),
    ).toBe('Fully billed');
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 600_000, remainingGrossMinor: 0, overByGrossMinor: 100_000 },
        'PHP',
      ),
    ).toBe('Over by ₱1,000.00');
  });

  it('says what a closed order never billed instead of calling it still to come', () => {
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 0, remainingGrossMinor: 500_000, overByGrossMinor: 0 },
        'PHP',
        true,
      ),
    ).toBe('₱5,000.00 not billed');
    expect(
      invoicedSummary(
        { invoicedGrossMinor: 500_000, remainingGrossMinor: 0, overByGrossMinor: 0 },
        'PHP',
        true,
      ),
    ).toBe('Fully billed');
  });

  it('gives every status words, an icon and a meaning, and survives one it does not know', () => {
    expect(Object.keys(ORDER_STATUS)).toEqual(['Draft', 'Approved', 'Closed', 'Cancelled']);
    expect(presentStatus('Approved').label).toBe('Approved');
    expect(presentStatus('Paused').label).toBe('Paused');
  });

  it('describes a firm by what it is to the company', () => {
    expect(kindLabel({ isSupplier: true, isSubcontractor: false })).toBe('Supplier');
    expect(kindLabel({ isSupplier: false, isSubcontractor: true })).toBe('Subcontractor');
    expect(kindLabel({ isSupplier: true, isSubcontractor: true })).toBe(
      'Supplier and subcontractor',
    );
  });

  it('shows a delivery chip on the list only for an approved order that has had something arrive or says when it is expected', () => {
    const base = { status: 'Approved', deliveryState: 'NotReceived', expectedDate: null } as const;
    const chip = (change: Partial<Parameters<typeof listDeliveryChip>[0]>) =>
      listDeliveryChip({ ...base, ...change }, '2026-11-02');

    expect(chip({})).toBeNull();
    expect(chip({ expectedDate: '2026-11-10' })).toMatchObject({
      label: 'Expected 10 Nov 2026',
      tone: 'neutral',
    });
    expect(chip({ deliveryState: 'PartlyReceived' })?.label).toBe('Partly delivered');
    expect(chip({ deliveryState: 'FullyReceived', expectedDate: '2026-11-10' })?.label).toBe(
      'Delivered in full',
    );
    // A draft, a closed order and one the server gave no state for show nothing, whatever the dates say.
    expect(chip({ status: 'Draft', expectedDate: '2026-11-10' })).toBeNull();
    expect(chip({ status: 'Closed', deliveryState: 'PartlyReceived' })).toBeNull();
    expect(chip({ deliveryState: null, expectedDate: '2026-11-10' })).toBeNull();
  });

  it('says an approved order is late once its day has passed and something is still to come', () => {
    const order = {
      status: 'Approved',
      deliveryState: 'NotReceived',
      expectedDate: '2026-11-10',
    } as const;

    expect(listDeliveryChip(order, '2026-11-10')?.label).toBe('Expected 10 Nov 2026');
    expect(listDeliveryChip(order, '2026-11-11')).toMatchObject({
      label: 'Late, expected 10 Nov 2026',
      tone: 'danger',
    });
    expect(
      listDeliveryChip({ ...order, deliveryState: 'PartlyReceived' }, '2026-11-11')?.label,
    ).toBe('Late, partly delivered');
    expect(listDeliveryChip({ ...order, deliveryState: 'FullyReceived' }, '2026-11-11')?.tone).toBe(
      'success',
    );
    expect(listDeliveryChip({ ...order, status: 'Closed' }, '2026-11-11')).toBeNull();
  });

  it('writes quantities the way a person says them', () => {
    expect(formatQuantity(10)).toBe('10');
    expect(formatQuantity(2.5)).toBe('2.5');
    expect(formatQuantity(0.0001)).toBe('0.0001');
    expect(formatQuantity(1250)).toBe('1,250');
  });

  it('says how much of a line has arrived and been billed', () => {
    expect(
      lineFlow(
        { quantity: 10, unit: 'pc', receivedQuantity: 4, invoicedGrossMinor: 200_000 },
        'PHP',
      ),
    ).toBe('4 of 10 pc delivered, ₱2,000.00 billed');
    expect(
      lineFlow({ quantity: 3, unit: 'kg', receivedQuantity: 1.5, invoicedGrossMinor: 0 }, 'PHP'),
    ).toBe('1.5 of 3 kg delivered, ₱0.00 billed');
  });

  it('warns about a bill ahead of delivery in words, and only when the server says so', () => {
    const line = {
      invoicedAheadOfDelivery: true,
      invoicedGrossMinor: 300_000,
      receivedValueGrossMinor: 200_000,
    };

    expect(aheadOfDeliveryNote(line, 'PHP')).toBe(
      'Billed ahead of delivery: ₱3,000.00 billed for ₱2,000.00 delivered so far. The bill stands.',
    );
    expect(aheadOfDeliveryNote({ ...line, invoicedAheadOfDelivery: false }, 'PHP')).toBeNull();
  });
});
