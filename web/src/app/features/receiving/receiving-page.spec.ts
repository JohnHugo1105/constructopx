import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ReceivingApi } from './receiving-api';
import { ReceivingPage } from './receiving-page';
import { listItem } from './receiving.fixtures';
import { ReceivingListParams, ReceivingOrderListItem } from './receiving.models';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

async function open(
  options: { items?: ReceivingOrderListItem[]; failure?: boolean; url?: string } = {},
) {
  const listOrders = vi.fn((params: ReceivingListParams) => {
    void params;
    return options.failure
      ? throwError(() => new ApiError({ status: 500, title: 'Something went wrong', detail: 'Try again in a moment.' }))
      : of({
          items: options.items ?? [
            listItem({ firstLine: 'Rebar 16 mm', lineCount: 2 }),
            listItem({
              id: 'order-2',
              number: 'PO-0002',
              supplierName: 'Cebu Hardware',
              projectName: 'Harbor Warehouse',
              subProjectName: 'Block B',
              expectedDate: null,
              deliveryState: 'PartlyReceived',
            }),
          ],
          orderCount: options.items?.length ?? 2,
          page: 1,
          pageSize: 25,
        });
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'receiving', component: ReceivingPage },
        { path: 'receiving/:id', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ReceivingApi, useValue: { listOrders } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    permissions: [Permission.projectsRead, Permission.receivingRecord],
    roles: ['WarehouseKeeper'],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/receiving', ReceivingPage);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, listOrders };
}

// The words count days ("8 days late"), so the day is held still. Timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T04:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ReceivingPage', () => {
  it('lists what is on its way: from whom, for which project and when, and leads to receiving it', async () => {
    const { root } = await open();

    const rows = root.querySelectorAll('[aria-labelledby="on-the-way"] a.list-row');
    expect(rows).toHaveLength(2);
    // An order is known by what is on it; its number is one line below.
    expect(text(rows[0]!, '.list-row__title')).toBe('Rebar 16 mm and 1 more');
    expect(texts(rows[0]!, '.list-row__sub')).toEqual([
      'PO-0001, Visayas Steel Trading',
      'Expected 5 Nov 2026, for Riverside Residences',
    ]);
    expect(text(rows[0]!, '.list-row__tag')).toBe('Nothing delivered yet');
    expect(text(rows[0]!, '.list-row__act')).toBe('Receive');
    expect(rows[0]!.getAttribute('href')).toBe('/receiving/order-1');

    // Without the first line, which an older server does not send, the number names it.
    expect(text(rows[1]!, '.list-row__title')).toBe('PO-0002');
    expect(text(rows[1]!, '.list-row__tag')).toBe('Partly delivered');
    expect(texts(rows[1]!, '.list-row__sub')[1]).toBe('No date given, for Harbor Warehouse, Block B');
  });

  it('says which deliveries are late, and by how much', async () => {
    const { root } = await open({
      items: [
        listItem({ expectedDate: '2026-10-30' }),
        listItem({ id: 'order-2', expectedDate: '2026-11-01', deliveryState: 'PartlyReceived' }),
        listItem({ id: 'order-3', expectedDate: '2026-11-02' }),
      ],
    });

    expect(texts(root, '.list-row__tag')).toEqual(['Late', 'Late, partly delivered', 'Nothing delivered yet']);
    expect(texts(root, '.list-row__sub').filter((line) => line.includes('xpected'))).toEqual([
      '3 days late, expected 30 Oct 2026, for Riverside Residences',
      '1 day late, expected 1 Nov 2026, for Riverside Residences',
      'Expected 2 Nov 2026, for Riverside Residences',
    ]);
  });

  it('shows no amount of money anywhere on the page', async () => {
    const { root } = await open();

    expect(root.textContent).not.toMatch(/₱|PHP|VAT|total|price|cost/i);
  });

  it('asks the server for the first page, and for a search when one is typed', async () => {
    const { harness, root, listOrders } = await open();

    expect(listOrders.mock.calls[0]![0]).toEqual({ search: '', page: 1, pageSize: 25 });
    vi.useFakeTimers();
    try {
      type(root, 'app-search-box input', 'steel');
      vi.advanceTimersByTime(400);
    } finally {
      vi.useRealTimers();
    }
    await settle(harness.fixture);

    expect(listOrders.mock.calls.at(-1)![0]).toMatchObject({ search: 'steel' });
  });

  it('says nothing is waiting, and why, when no order is awaiting delivery', async () => {
    const { root } = await open({ items: [] });

    expect(text(root, 'app-empty-state')).toContain('Nothing is waiting to be delivered');
    expect(text(root, 'app-empty-state')).toContain(
      'once the office approves it, and stays until everything on it has arrived',
    );
    expect(root.querySelector('app-search-box')).toBeNull();
    expect(root.querySelector('.list-row')).toBeNull();
  });

  it('says no delivery matches a search and offers a way back to every delivery', async () => {
    const { root, harness, listOrders } = await open({
      items: [],
      url: '/receiving?search=nothing',
    });

    expect(text(root, 'app-empty-state')).toContain('No deliveries match');
    expect(root.querySelector('app-search-box')).not.toBeNull();
    buttonNamed(root, 'Show every delivery').click();
    await settle(harness.fixture);
    expect(listOrders.mock.calls.at(-1)![0]).toEqual({ search: '', page: 1, pageSize: 25 });
  });

  it('says what happened when the list can’t be loaded, and offers to try again', async () => {
    const { root } = await open({ failure: true });

    expect(text(root, 'app-api-error-alert')).toContain('Something went wrong');
    expect(texts(root, 'app-api-error-alert button')).toContain('Try again');
    expect(root.querySelector('app-empty-state')).toBeNull();
  });
});
