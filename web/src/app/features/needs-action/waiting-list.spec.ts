import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { actionGroup, actionRow, everyGroup, warehouseKeeperResult } from './needs-action.fixtures';
import { NeedsActionGroup } from './needs-action.models';
import { WaitingList } from './waiting-list';

async function open(
  groups: readonly NeedsActionGroup[] | null,
  person: Parameters<typeof signInForTest>[2] = {},
) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), person);
  const fixture = TestBed.createComponent(WaitingList);
  fixture.componentRef.setInput('groups', groups);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}
const rowNamed = (root: HTMLElement, title: string) =>
  Array.from(root.querySelectorAll<HTMLElement>('.list-row')).find(
    (row) => text(row, '.list-row__title') === title,
  )!;

describe('WaitingList', () => {
  it('counts everything that waits and lists it by when it wants attention', async () => {
    const { root } = await open(everyGroup().groups);

    expect(text(root, 'h2')).toBe('Waiting for you');
    expect(text(root, '.panel__head .text-muted')).toBe('32 things');
    expect(texts(root, 'h3')).toEqual(['Decide', 'Do today', 'Coming up']);
    expect(root.querySelectorAll('.list-row')).toHaveLength(11);
  });

  it('makes the whole row the way to the record, and decides nothing here', async () => {
    const { root } = await open(everyGroup().groups);

    const order = rowNamed(root, 'Approve order PO-0012, Visayas Steel');
    expect(order.tagName).toBe('A');
    expect(order.getAttribute('href')).toBe('/purchasing/orders/po-12');
    expect(text(order, '.list-row__sub')).toBe('Riverside Residences. Waiting 3 days');
    expect(text(order, '.money')).toBe('₱1,250,000.00');
    expect(root.querySelectorAll('button')).toHaveLength(0);
  });

  it('says in words, with an icon, that something is late', async () => {
    const { root } = await open(everyGroup().groups);

    const late = rowNamed(root, 'Collect BILL-0003, ACME Realty');
    expect(text(late, 'app-status-chip')).toBe('Overdue');
    expect(late.querySelector('app-status-chip app-icon')).not.toBeNull();
    expect(text(rowNamed(root, 'Performance bond PB-14, Metro Surety'), 'app-status-chip')).toBe(
      'Expired',
    );
    expect(rowNamed(root, 'Update progress').querySelector('app-status-chip')).toBeNull();
  });

  it('shows a Warehouse Keeper the deliveries, on the page without prices, and no amount anywhere', async () => {
    const { root } = await open(warehouseKeeperResult().groups, {
      roles: ['WarehouseKeeper'],
      permissions: [Permission.projectsRead, Permission.inventoryRead, Permission.receivingRecord],
    });

    expect(
      Array.from(root.querySelectorAll('.list-row')).map((row) => row.getAttribute('href')),
    ).toEqual(['/receiving/po-7', '/receiving/po-8']);
    expect(root.textContent).not.toMatch(/₱|PHP|\d+\.\d{2}/);
    // A delivery is late, not overdue.
    expect(text(root, 'app-status-chip')).toBe('Late');
  });

  it('shows the first few of a long part and opens the rest on request', async () => {
    const rows = Array.from({ length: 8 }, (_, index) =>
      actionRow({ id: `po-${index}`, label: `PO-000${index}` }),
    );
    const { fixture, root } = await open([actionGroup('purchase-orders-to-approve', rows, 12)]);
    expect(root.querySelectorAll('.list-row')).toHaveLength(5);
    // The number in all waits until every listed row shows.
    expect(root.querySelector('.rows__note')).toBeNull();

    buttonNamed(root, 'Show 3 more').click();
    await settle(fixture);

    expect(root.querySelectorAll('.list-row')).toHaveLength(8);
    expect(text(root, '.rows__note')).toBe(
      'Purchase orders waiting for your approval: 12 in total, the 8 most urgent are listed.',
    );
    TestBed.resetTestingModule();

    // Six rows show at once: a button would take the room of the sixth.
    const six = await open([actionGroup('purchase-orders-to-approve', rows.slice(0, 6))]);
    expect(six.root.querySelectorAll('.list-row')).toHaveLength(6);
  });

  it('uses the singular for one thing', async () => {
    const { root } = await open([actionGroup('bills-to-issue', [actionRow()])]);

    expect(text(root, '.panel__head .text-muted')).toBe('1 thing');
  });

  it('says nothing waits, once it knows', async () => {
    const loading = await open(null);
    expect(loading.root.querySelector('app-skeleton')).not.toBeNull();
    expect(loading.root.querySelector('app-empty-state')).toBeNull();

    loading.fixture.componentRef.setInput('groups', [actionGroup('bonds-to-attend', [])]);
    await settle(loading.fixture);
    expect(text(loading.root, 'app-empty-state')).toContain('Nothing is waiting for you');
    expect(loading.root.querySelector('.panel__head .text-muted')).toBeNull();
  });
});
