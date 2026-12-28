import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { BillingApi } from '../billing/billing-api';
import { listBill } from '../billing/billing.fixtures';
import { InventoryApi } from '../inventory/inventory-api';
import { hammers, listItemOf } from '../inventory/inventory.fixtures';
import { ProjectsApi } from '../projects/projects-api';
import { PurchasingApi } from '../purchasing/purchasing-api';
import { listItem as orderItem, supplierFixture } from '../purchasing/purchasing.fixtures';
import { ReceivingApi } from '../receiving/receiving-api';
import { listItem as deliveryItem } from '../receiving/receiving.fixtures';
import { SubcontractsApi } from '../subcontracts/subcontracts-api';
import { listItem as subcontractItem } from '../subcontracts/subcontracts.fixtures';
import { WorkforceApi } from '../workforce/workforce-api';
import { listItem as workerItem } from '../workforce/workforce.fixtures';
import { SearchFinder } from './search-finder';
import { SEARCH_SCOPES, SearchScopeKey, searchHint } from './search-scopes';

const project = {
  id: 'p1',
  name: 'Riverside Residences',
  client: 'Riverside Development Corp.',
  location: null,
};

async function finder(orders: () => Observable<unknown> = () => of(pageOf([orderItem()]))) {
  const listOrders = vi.fn(orders);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ProjectsApi, useValue: { list: () => of(pageOf([project])) } },
      {
        provide: PurchasingApi,
        useValue: { listOrders, listSuppliers: () => of(pageOf([supplierFixture()])) },
      },
      { provide: SubcontractsApi, useValue: { list: () => of(pageOf([subcontractItem()])) } },
      {
        provide: BillingApi,
        useValue: { listBills: () => of(pageOf([listBill(), listBill({ number: null })])) },
      },
      { provide: WorkforceApi, useValue: { list: () => of(pageOf([workerItem()])) } },
      {
        provide: ReceivingApi,
        useValue: { listOrders: () => of({ ...pageOf([deliveryItem()]), orderCount: 6 }) },
      },
      { provide: InventoryApi, useValue: { list: () => of(pageOf([listItemOf(hammers())])) } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
  const service = TestBed.inject(SearchFinder);
  const find = (key: SearchScopeKey) =>
    firstValueFrom(
      service.find(
        SEARCH_SCOPES.find((scope) => scope.key === key)!,
        'river',
      ),
    );
  return { find, listOrders };
}

describe('SearchFinder', () => {
  it('asks a list for its first few matches with none of the list’s own filters set', async () => {
    const { find, listOrders } = await finder();

    await find('orders');

    expect(listOrders).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'river', page: 1, pageSize: 4, status: '', projectId: '' }),
    );
  });

  it('words each kind so that two alike can be told apart, and links it to its page', async () => {
    const { find } = await finder();
    const first = async (key: SearchScopeKey) => (await find(key)).hits[0];

    expect(await first('projects')).toEqual({
      title: 'Riverside Residences',
      sub: 'Riverside Development Corp.',
      link: ['/projects', 'p1'],
    });
    expect(await first('orders')).toEqual({
      title: 'PO-0001, Visayas Steel Trading',
      sub: 'Riverside Residences, ₱5,000.00',
      link: ['/purchasing/orders', 'order-1'],
    });
    expect(await first('subcontracts')).toMatchObject({
      title: 'SC-0001, Dela Cruz Electrical',
      sub: 'Electrical works, Riverside Residences',
    });
    expect(await first('workers')).toMatchObject({
      title: 'Juan Dela Cruz',
      sub: 'Foreman, W-001, Riverside Residences',
    });
    expect((await first('stock'))!.title).toBe('Claw hammer 16 oz');
    expect((await first('suppliers'))!.sub).toContain('Supplier');
    // The words of the Deliveries page itself.
    expect((await first('deliveries'))!.sub).toMatch(
      /xpected 5 Nov 2026, for Riverside Residences$/,
    );
  });

  it('names a bill by its number, or as a draft while it has none', async () => {
    const { find } = await finder();

    expect((await find('bills')).hits.map((hit) => hit.title)).toEqual([
      'Bill BILL-0001, Riverside Residences',
      'Draft bill, Riverside Residences',
    ]);
    expect((await find('bills')).hits[0]!.sub).toBe('₱1,976,000.00, due 30 Oct 2026');
  });

  it('never shows a price where the list itself shows none', async () => {
    const { find } = await finder();

    for (const key of ['deliveries', 'stock', 'workers'] as const)
      expect(JSON.stringify((await find(key)).hits)).not.toContain('₱');
    // The page of deliveries is one part of the orders that are still to come.
    expect((await find('deliveries')).total).toBe(6);
  });

  it('answers that a list failed instead of failing the whole search', async () => {
    const { find } = await finder(() =>
      throwError(() => new ApiError({ status: 503, title: 'Down', detail: 'Try again later.' })),
    );

    expect(await find('orders')).toMatchObject({ hits: [], total: 0, failed: true });
    expect((await find('projects')).failed).toBe(false);
  });
});

describe('searchHint', () => {
  it('names the first three things this person can find', () => {
    expect(searchHint(() => true)).toBe('Search orders, bills, people');
    const store = ['projects.read', 'inventory.read', 'receiving.record'];
    expect(searchHint((permission) => store.includes(permission))).toBe(
      'Search deliveries, stock, projects',
    );
    expect(searchHint(() => false)).toBe('Search');
  });
});
