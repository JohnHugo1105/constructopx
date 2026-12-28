import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { settle, text, texts } from '../../testing/dom';
import { NextDeliveryLead } from './next-delivery-lead';
import { ReceivingApi } from './receiving-api';
import { listItem, partlyDelivered, receivingLine } from './receiving.fixtures';
import { ReceivingOrder } from './receiving.models';

async function open(order: ReceivingOrder | null, orderCount = 1) {
  const listOrders = vi.fn(() =>
    of({
      items: order ? [listItem()] : [],
      orderCount: order ? orderCount : 0,
      page: 1,
      pageSize: 1,
    }),
  );
  const getOrder = vi.fn(() => of(order));
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ReceivingApi, useValue: { listOrders, getOrder } }],
  });
  const fixture = TestBed.createComponent(NextDeliveryLead);
  await settle(fixture);
  return { root: fixture.nativeElement as HTMLElement, getOrder };
}
const links = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('.actions a')).map((link) => [
    link.textContent!.trim(),
    link.getAttribute('href'),
  ]);

// The words count days ("8 days late"), so the day is held still. Timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T04:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('NextDeliveryLead', () => {
  it('says what is still to come, when and where to, with a bar for each item', async () => {
    const { root } = await open(partlyDelivered(), 4);

    expect(texts(root, '.strip span')).toEqual(['Visayas Steel Trading', 'PO-0001']);
    expect(text(root, 'h2')).toBe('2 items still to come');
    expect(text(root, '.text')).toBe('Expected Thu, 5 Nov 2026, for Riverside Residences.');
    expect(texts(root, '.line b')).toEqual(['Rebar 16 mm', 'Tie wire']);
    expect(texts(root, '.line span')).toEqual(['4 of 10 pc here', '0 of 3 kg here']);
    expect(links(root)).toEqual([
      ['Receive this delivery', '/receiving/order-1'],
      ['See all 4 deliveries', '/receiving'],
    ]);
  });

  it('says how late it is once its day has passed', async () => {
    const { root } = await open(partlyDelivered({ expectedDate: '2026-10-29' }));

    expect(text(root, '.text')).toBe(
      '4 days late, expected Thu, 29 Oct 2026, for Riverside Residences.',
    );
  });

  it('never shows a price, and lists only what has not arrived', async () => {
    const { root } = await open(
      partlyDelivered({
        lines: [
          receivingLine({ receivedQuantity: 10, remainingQuantity: 0 }),
          receivingLine({
            id: 'line-2',
            description: 'Tie wire',
            unit: 'kg',
            orderedQuantity: 3,
            remainingQuantity: 3,
          }),
        ],
      }),
    );

    expect(text(root, 'h2')).toBe('3 kg of Tie wire still to come');
    expect(root.querySelectorAll('.lines li')).toHaveLength(1);
    expect(root.textContent).not.toMatch(/₱|PHP|\d+\.\d{2}/);
  });

  it('says no delivery is on its way, and asks for no order', async () => {
    const { root, getOrder } = await open(null);

    expect(text(root, 'h2')).toBe('No delivery is on its way');
    expect(links(root)).toEqual([]);
    expect(getOrder).not.toHaveBeenCalled();
  });
});
