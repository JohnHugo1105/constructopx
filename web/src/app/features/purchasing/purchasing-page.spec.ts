import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, texts } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { PurchasingApi } from './purchasing-api';
import { PurchasingPage } from './purchasing-page';
import { RIVERSIDE_ID, listItem } from './purchasing.fixtures';
import { PurchaseOrderListParams } from './purchasing.models';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

async function open(
  options: {
    items?: ReturnType<typeof listItem>[];
    permissions?: readonly string[];
    url?: string;
  } = {},
) {
  const listOrders = vi.fn((params: PurchaseOrderListParams) => {
    void params;
    return of(
      pageOf(
        options.items ?? [
          listItem({ firstLine: 'Rebar 16 mm' }),
          listItem({
            id: 'order-2',
            number: 'PO-0002',
            status: 'Draft',
            supplierName: 'Tilemart Cebu',
            firstLine: 'Floor tiles 60x60',
            lineCount: 1,
            grossMinor: 158_000_000,
          }),
        ],
      ),
    );
  });
  const projectLookup = vi.fn(() =>
    of([
      { id: RIVERSIDE_ID, name: 'Riverside Residences', status: 'Active', subProjects: [] },
      { id: 'p2', name: 'Harbor Warehouse', status: 'Active', subProjects: [] },
    ]),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'purchasing', component: PurchasingPage },
        { path: 'purchasing/orders/new', component: Blank },
        { path: 'purchasing/orders/:id', component: Blank },
        { path: 'purchasing/suppliers', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PurchasingApi, useValue: { listOrders, projectLookup } },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { permissions: options.permissions } : {},
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/purchasing', PurchasingPage);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement, listOrders };
}

const READER = [Permission.purchasingRead, Permission.projectsRead];

// The words count days ("8 days late"), so the day is held still. Timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T04:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PurchasingPage', () => {
  it('lists each order as what it buys, its number, supplier, project and date, where it stands and its total', async () => {
    const { root } = await open();

    expect(texts(root, '.list-row__title')).toEqual([
      'Rebar 16 mm and 1 more',
      'Floor tiles 60x60',
    ]);
    expect(texts(root, '.list-row__sub')).toEqual([
      'PO-0001, Visayas Steel Trading, Riverside Residences, 20 Oct 2026',
      'PO-0002, Tilemart Cebu, Riverside Residences, 20 Oct 2026',
    ]);
    expect(texts(root, '.list-row app-status-chip')).toEqual(['Approved', 'Draft']);
    expect(texts(root, '.list-row__end')).toEqual(['₱5,000.00', '₱1,580,000.00']);
    expect(root.querySelector('.list-row')!.getAttribute('href')).toBe(
      '/purchasing/orders/order-1',
    );
  });

  it('asks for the first page of every order, and for one status when a chip is pressed', async () => {
    const { harness, root, listOrders } = await open();

    expect(listOrders.mock.calls[0]![0]).toMatchObject({
      status: '',
      projectId: '',
      search: '',
      page: 1,
      pageSize: 25,
    });
    buttonNamed(root, 'Draft').click();
    await settle(harness.fixture);

    expect(listOrders.mock.calls.at(-1)![0]).toMatchObject({ status: 'Draft' });
  });

  it('narrows the list to one project from the same row of choices, and says so on the pick', async () => {
    const { harness, root, listOrders } = await open();

    const pick = root.querySelector<HTMLSelectElement>('.filter-chips select')!;
    expect(pick.classList).not.toContain('filter-pick--on');
    pick.value = RIVERSIDE_ID;
    pick.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(harness.fixture);

    expect(listOrders.mock.calls.at(-1)![0]).toMatchObject({ projectId: RIVERSIDE_ID });
    expect(root.querySelector('.filter-chips select')!.classList).toContain('filter-pick--on');
  });

  it('gives people who draft orders the one next step, and nobody else', async () => {
    const manager = await open();
    expect(buttonNamed(manager.root, 'New purchase order').getAttribute('href')).toBe(
      '/purchasing/orders/new',
    );
    expect(manager.root.querySelectorAll('.btn--primary')).toHaveLength(1);
    TestBed.resetTestingModule();

    const reader = await open({ permissions: READER });
    expect(reader.root.textContent).not.toContain('New purchase order');
  });

  it('invites a drafter to raise the first order, and tells everyone else who can', async () => {
    const drafter = await open({ items: [] });
    expect(drafter.root.textContent).toContain('No purchase orders yet');
    expect(drafter.root.textContent).toContain('Raise a purchase order to a supplier');
    TestBed.resetTestingModule();

    const reader = await open({ items: [], permissions: READER });
    expect(reader.root.textContent).toContain('A cost engineer or accountant can raise the first purchase order.');
  });

  it('offers the suppliers tab only to people who may read suppliers', async () => {
    const withSuppliers = await open({ permissions: [...READER, Permission.suppliersRead] });
    expect(texts(withSuppliers.root, '.tab')).toEqual(['Orders', 'Suppliers']);
    TestBed.resetTestingModule();

    const without = await open({ permissions: READER });
    expect(without.root.querySelector('.tab')).toBeNull();
  });

  it('says how far the delivery is instead of "Approved" once that is the question left', async () => {
    const { root } = await open({
      items: [
        listItem({ id: 'o1', number: 'PO-0001', deliveryState: 'PartlyReceived' }),
        listItem({
          id: 'o2',
          number: 'PO-0002',
          deliveryState: 'NotReceived',
          expectedDate: '2026-11-10',
        }),
        listItem({ id: 'o3', number: 'PO-0003', deliveryState: 'NotReceived' }),
        listItem({
          id: 'o4',
          number: 'PO-0004',
          status: 'Draft',
          deliveryState: null,
          expectedDate: '2026-11-10',
        }),
        listItem({
          id: 'o5',
          number: 'PO-0005',
          deliveryState: 'NotReceived',
          expectedDate: '2026-10-28',
        }),
      ],
    });

    expect(texts(root, '.list-row app-status-chip')).toEqual([
      'Partly delivered',
      'Expected 10 Nov 2026',
      'Approved',
      'Draft',
      'Late, expected 28 Oct 2026',
    ]);
  });

  it('strikes the amount of a cancelled order, which no longer counts', async () => {
    const { root } = await open({
      items: [listItem({ id: 'o1' }), listItem({ id: 'o2', status: 'Cancelled', deliveryState: null })],
    });

    expect(
      Array.from(root.querySelectorAll('.list-row'), (row) => row.classList.contains('list-row--void')),
    ).toEqual([false, true]);
  });
});
