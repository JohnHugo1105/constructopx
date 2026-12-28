import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import {
  buttonNamed,
  flushMicrotasks,
  openMore,
  settle,
  stepsOf,
  text,
  texts,
  type,
} from '../../testing/dom';
import { VIEWER_PERMISSIONS, pageOf, signInForTest } from '../../testing/session-fixture';
import { InventoryApi } from './inventory-api';
import {
  HAMMER_HISTORY,
  PROJECT_LOOKUP,
  RIVERSIDE_ID,
  conflict,
  excavator,
  hammers,
  movement,
  onProject,
  ruleViolation,
  warehouse,
} from './inventory.fixtures';
import { InventoryItem, StockMovement } from './inventory.models';
import { ItemDetailPage } from './item-detail-page';
import { NOT_REVERSIBLE } from './movement-presentation';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

interface Options {
  readonly item?: InventoryItem;
  readonly history?: readonly StockMovement[];
  readonly historyTotal?: number;
  readonly permissions?: readonly string[];
  readonly phone?: boolean;
  readonly url?: string;
  readonly get?: Mock<Call>;
  readonly api?: Record<string, Mock<Call>>;
}

async function open(options: Options = {}) {
  const item = options.item ?? hammers();
  const get = options.get ?? stub(() => of(item));
  const history = options.history ?? HAMMER_HISTORY;
  const movements = stub((_id, page) =>
    of(pageOf(history, options.historyTotal ?? history.length, page as number)),
  );
  const api = {
    get,
    movements,
    projectLookup: stub(() => of(PROJECT_LOOKUP)),
    ...options.api,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'stock/:id', component: ItemDetailPage },
          { path: 'stock/:id/edit', component: Blank },
          { path: 'stock', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: InventoryApi, useValue: api },
      {
        provide: Viewport,
        useValue: { isTablet: signal(!options.phone), isDesktop: signal(!options.phone) },
      },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.permissions ? { roles: ['Custom'], permissions: options.permissions } : {},
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? `/stock/${item.id}`, ItemDetailPage);
  await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    api,
    get,
    movements,
    router: TestBed.inject(Router),
    toast: TestBed.inject(ToastService),
  };
}

type View = Awaited<ReturnType<typeof open>>;

const readOnly = { permissions: VIEWER_PERMISSIONS };
/** "Warehouse 14 pc" for each place that holds some. */
const placesIn = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[aria-labelledby="where-heading"] .facts > div')).map(
    (place) => `${text(place, 'dt')} ${text(place, 'dd')}`,
  );
const totalOf = (root: HTMLElement) => text(root, '.verdict__amount');
const about = (root: HTMLElement) => text(root, '.page-header__description');
const rowsOf = (root: HTMLElement) => root.querySelectorAll<HTMLElement>('.movement');
const reverseIn = (row: HTMLElement) => row.querySelector<HTMLButtonElement>('button');
const submit = async (view: View) => {
  view.root.querySelector<HTMLButtonElement>('dialog button[type="submit"]')!.click();
  await settle(view.harness.fixture);
  await flushMicrotasks(6);
  await settle(view.harness.fixture);
};
async function choosePlace(view: View, controlName: string, value: string) {
  const select = view.root.querySelector<HTMLSelectElement>(
    `dialog select[formControlName="${controlName}"]`,
  )!;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await settle(view.harness.fixture);
}

describe('ItemDetailPage: what it shows', () => {
  it('asks for the item and the first page of its history', async () => {
    const { get, movements } = await open();

    expect(get).toHaveBeenCalledWith('item-hammer');
    expect(movements).toHaveBeenCalledWith('item-hammer', 1, 25);
  });

  it('shows what it is, how many there are and where, with the unit', async () => {
    const { root } = await open();

    expect(text(root, 'h1')).toBe('Claw hammer 16 oz');
    // "Active" is the normal state, so nothing says it.
    expect(about(root)).toBe('Tool, Stanley');
    expect(totalOf(root)).toBe('24 pc');
    expect(placesIn(root)).toEqual(['Warehouse 14 pc', 'Riverside Residences 10 pc']);
    expect(text(root, '.verdict')).toContain('₱450.00 each, including VAT');
    expect(root.querySelector('app-alert')).toBeNull();
  });

  it('shows the serial number of a single piece, and no zero or empty place for an item with nothing left', async () => {
    const { root } = await open({ item: excavator() });
    expect(about(root)).toBe('Machinery, Komatsu, serial PC200-8-A41127');
    expect(totalOf(root)).toBe('1 unit');

    TestBed.resetTestingModule();
    const empty = await open({
      item: hammers({ totalQuantity: 0, balances: [] }),
    });
    expect(totalOf(empty.root)).toBe('No stock anywhere');
    expect(placesIn(empty.root)).toEqual([]);
  });

  it('says there is no cost on record only to those who would see one', async () => {
    const unpriced = hammers({ unitCostMinor: 0 });
    const reader = await open({ item: unpriced, ...readOnly });
    expect(reader.root.textContent).toContain('No cost on record');
    TestBed.resetTestingModule();

    // The API gives a warehouse keeper no price of any item, so its absence says nothing.
    const keeper = await open({
      item: unpriced,
      permissions: [Permission.inventoryRead, Permission.inventoryManage],
    });
    expect(keeper.root.textContent).not.toMatch(/cost/i);
  });

  it('keeps the purchase details in their own panel', async () => {
    const { root } = await open();

    const details = root.querySelector('[aria-labelledby="purchase-heading"]')!;
    expect(text(details, 'h2')).toBe('Purchase details');
    expect(texts(details, 'dt')).toEqual(['Purchased', 'Supplier', 'Invoice number']);
    expect(texts(details, 'dd')).toEqual(['1 Jun 2026', 'Hardware Hub', 'HH-1001']);
  });

  it('puts the history before the purchase details on a phone, with the steps in reach at the bottom', async () => {
    const { root, harness } = await open({ phone: true });

    expect(texts(root, '.split h2')).toEqual(['Where it is', 'History', 'Purchase details']);
    expect(root.querySelector('.verdict__steps')).toBeNull();
    expect(text(root, '.action-bar .btn--primary')).toBe('Move stock');
    expect((await stepsOf(harness.fixture)).length).toBeGreaterThan(1);
  });

  it('says plainly when the item cannot be found, and offers a way back instead of a retry', async () => {
    const get = stub(() =>
      throwError(
        () =>
          new ApiError({
            status: 404,
            title: 'Not found',
            detail: "We couldn't find that item.",
            code: 'not_found',
          }),
      ),
    );
    const { root } = await open({ get });

    expect(text(root, 'app-api-error-alert')).toContain("We couldn't find that item.");
    expect(root.textContent).not.toContain('Try again');
    expect(buttonNamed(root, 'Back to stock').getAttribute('href')).toBe('/stock');
  });
});

describe('ItemDetailPage: the history', () => {
  const full: readonly StockMovement[] = [
    movement({
      id: 'm-charged',
      quantity: 4,
      chargedAmountMinor: 180000,
      note: 'For the slab pour',
      date: '2026-09-02',
    }),
    movement({
      id: 'm-reversal',
      type: 'Reversal',
      fromName: 'Riverside Residences',
      toName: 'Warehouse',
      quantity: 6,
      date: '2026-08-20',
      note: 'Wrong site',
      reversalOfMovementId: 'm-wrong',
    }),
    movement({
      id: 'm-wrong',
      quantity: 6,
      date: '2026-08-19',
      isReversed: true,
      toName: 'Harbor Warehouse',
    }),
    movement({
      id: 'm-count',
      type: 'Adjustment',
      fromName: 'Warehouse',
      toName: null,
      quantity: 2,
      date: '2026-08-10',
      note: 'Found two broken',
    }),
    ...HAMMER_HISTORY.slice(1),
  ];

  it('lists each line newest first: what happened, how much, when and by whom, the charge and the note', async () => {
    const { root } = await open({ history: full });

    const rows = rowsOf(root);
    expect(rows).toHaveLength(5);
    expect(text(rows[0]!, '.list-row__title')).toBe('Moved from Warehouse to Riverside Residences');
    expect(text(rows[0]!, '.list-row__end')).toBe('4 pc');
    expect(texts(rows[0]!, '.list-row__sub')).toEqual([
      '2 Sep 2026, recorded by Wilson Warehouse-Keeper',
      'Charged ₱1,800.00 to Riverside Residences',
      'Note: For the slab pour',
    ]);
    // A count and a purchase say what happened, not a side outside the system.
    expect(text(rows[3]!, '.list-row__title')).toBe('Count found fewer at Warehouse');
    expect(text(rows[4]!, '.list-row__title')).toBe('Received into Warehouse');
  });

  it('marks a line that was reversed, so nobody has to guess', async () => {
    const { root } = await open({ history: full });

    const rows = Array.from(rowsOf(root));
    expect(rows.map((row) => text(row, 'app-status-chip'))).toEqual(['', '', 'Reversed', '', '']);
    expect(rows[2]!.classList).toContain('list-row--void');
  });

  it('shows read-only people the history, with the Reversed marker, and nothing to click', async () => {
    const { root } = await open({ history: full, ...readOnly });

    expect(rowsOf(root)).toHaveLength(5);
    expect(text(rowsOf(root)[2]!, 'app-status-chip')).toBe('Reversed');
    expect(root.querySelector('.movement button')).toBeNull();
    expect(root.querySelector('.why-not')).toBeNull();
  });

  it('offers Reverse only on lines that can be reversed, and says why on the ones that cannot', async () => {
    const { root } = await open({ history: full });

    const rows = rowsOf(root);
    // The charged transfer, the count and the purchase can be reversed.
    for (const index of [0, 3, 4]) expect(reverseIn(rows[index]!)).not.toBeNull();
    // A reversal cannot be reversed, and says so in plain words.
    expect(reverseIn(rows[1]!)).toBeNull();
    expect(text(rows[1]!, '.why-not')).toBe(NOT_REVERSIBLE.reversal);
    // A line that was already reversed carries its marker and no button.
    expect(reverseIn(rows[2]!)).toBeNull();
    expect(rows[2]!.querySelector('.why-not')).toBeNull();
  });

  it('names each Reverse button after its line, for screen readers', async () => {
    const { root } = await open({ history: full });

    expect(reverseIn(rowsOf(root)[0]!)!.getAttribute('aria-label')).toBe(
      'Reverse the transfer of 4 pc on 2 Sep 2026',
    );
  });

  it('pages on the server and keeps the page in the address', async () => {
    const view = await open({ historyTotal: 60 });
    expect(text(view.root, '.pager__summary')).toBe('Showing 1 to 25 of 60 movements');

    buttonNamed(view.root, 'Next').click();
    await settle(view.harness.fixture);

    expect(view.router.url).toBe('/stock/item-hammer?page=2');
    expect(view.movements).toHaveBeenLastCalledWith('item-hammer', 2, 25);
  });
});

describe('ItemDetailPage: who can act', () => {
  it('leads people who manage stock with Move stock, and folds the rest under More', async () => {
    const view = await open();

    expect(texts(view.root, '.verdict__steps .btn--primary')).toEqual(['Move stock']);
    expect(await stepsOf(view.harness.fixture)).toEqual([
      'Move stock',
      'Receive more stock',
      'Count stock',
      'Write off',
      'Retire item',
      'Edit details',
    ]);
    const edit = view.root.querySelector<HTMLAnchorElement>('.menu__item[href]')!;
    expect(edit.getAttribute('href')).toBe('/stock/item-hammer/edit');
  });

  it('never offers to restock a single piece', async () => {
    const view = await open({ item: excavator() });

    expect(await stepsOf(view.harness.fixture)).toEqual([
      'Move stock',
      'Count stock',
      'Write off',
      'Retire item',
      'Edit details',
    ]);
  });

  it('shows people who can only read stock no action at all', async () => {
    const { root, harness } = await open({ ...readOnly });

    expect(await stepsOf(harness.fixture)).toEqual([]);
    expect(root.querySelector('app-menu')).toBeNull();
    expect(texts(root, 'button')).not.toContain('Move stock');
    expect(totalOf(root)).toBe('24 pc');
    expect(rowsOf(root)).toHaveLength(2);
  });
});

describe('ItemDetailPage: a retired item', () => {
  const retired = excavator({
    status: 'Retired',
    retiredReason: 'Engine failed beyond repair',
    totalQuantity: 0,
    balances: [],
    version: 7,
  });
  const writeOff = movement({
    id: 'm-writeoff',
    type: 'WriteOff',
    fromName: 'Riverside Residences',
    toName: null,
    quantity: 1,
    date: '2026-09-01',
    note: 'Engine failed beyond repair',
  });
  const history = [
    writeOff,
    movement({
      id: 'm-purchase',
      type: 'Purchase',
      fromName: null,
      toName: 'Warehouse',
      quantity: 1,
    }),
  ];

  it('says it is retired and why, and offers no movement or edit action', async () => {
    const { root, harness } = await open({ item: retired, history });

    expect(about(root)).toBe('Machinery, Komatsu, serial PC200-8-A41127, retired');
    expect(text(root, 'app-alert .alert__title')).toBe('This item is retired');
    expect(text(root, 'app-alert')).toContain(
      "It can't be moved, counted or edited. Reason: Engine failed beyond repair.",
    );
    expect(await stepsOf(harness.fixture)).toEqual([]);
    expect(root.querySelector('app-menu')).toBeNull();
    expect(root.textContent).not.toContain('Move stock');
    expect(root.textContent).not.toContain('Edit details');
  });

  it('still lets its write-off be reversed, and explains why the other lines cannot be', async () => {
    const { root } = await open({ item: retired, history });

    const rows = rowsOf(root);
    expect(text(rows[0]!, 'button')).toBe('Reverse');
    expect(reverseIn(rows[1]!)).toBeNull();
    expect(text(rows[1]!, '.why-not')).toBe(NOT_REVERSIBLE.retired);
    expect(text(root, 'app-alert')).toContain(
      'Only its write-off can be reversed, from the history below.',
    );
  });

  it('shows a reader the retirement without the hint about reversing', async () => {
    const { root } = await open({ item: retired, history, ...readOnly });

    expect(text(root, 'app-alert .alert__title')).toBe('This item is retired');
    expect(text(root, 'app-alert')).toContain("It can't be moved, counted or edited");
    expect(text(root, 'app-alert')).not.toContain('Only its write-off can be reversed');
    expect(root.querySelector('.movement button')).toBeNull();
  });
});

describe('ItemDetailPage: after an action', () => {
  const moved = hammers({
    version: 4,
    balances: [warehouse(10), onProject(14)],
  });

  it("takes the server's answer as the item and fetches the history again, so the page agrees with itself", async () => {
    const transfer = stub(() => of(moved));
    const view = await open({ api: { transfer }, history: HAMMER_HISTORY });
    expect(view.movements).toHaveBeenCalledTimes(1);

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    expect(text(view.root, 'dialog h2')).toBe('Move stock');
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);

    expect(transfer).toHaveBeenCalledWith(
      'item-hammer',
      expect.objectContaining({ quantity: 4, version: 3 }),
    );
    // The balances come from the answer, not from a second request for the item ...
    expect(placesIn(view.root)).toEqual(['Warehouse 10 pc', 'Riverside Residences 14 pc']);
    expect(view.get).toHaveBeenCalledTimes(1);
    // ... and the history is fetched again from its newest line.
    expect(view.movements).toHaveBeenCalledTimes(2);
    expect(view.movements).toHaveBeenLastCalledWith('item-hammer', 1, 25);
    expect(view.root.querySelector('dialog')).toBeNull();
    expect(view.toast.toasts().at(-1)?.message).toBe('Stock moved.');
  });

  it('never shows the new balances beside the old history: both change together, and the dialog stays busy until then', async () => {
    const newest = movement({ id: 'move-new', quantity: 4, note: 'Fourth move' });
    const gate = new Subject<ReturnType<typeof pageOf<StockMovement>>>();
    const transfer = stub(() => of(moved));
    const movements = stub(() => of(pageOf(HAMMER_HISTORY))).mockReturnValueOnce(
      of(pageOf(HAMMER_HISTORY)),
    );
    movements.mockReturnValueOnce(gate);
    const view = await open({ api: { transfer, movements } });

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);

    // The server has answered, but the newest history has not arrived: the page still shows the old state, and the dialog
    // is still there, busy, so the move cannot be sent twice.
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(placesIn(view.root)).toEqual(['Warehouse 14 pc', 'Riverside Residences 10 pc']);
    expect(rowsOf(view.root)).toHaveLength(2);
    expect(view.root.querySelector('dialog')).not.toBeNull();
    expect(view.root.querySelector('dialog button[type="submit"]')!.getAttribute('aria-busy')).toBe(
      'true',
    );
    view.root.querySelector<HTMLButtonElement>('dialog button[type="submit"]')!.click();
    await settle(view.harness.fixture);
    expect(transfer).toHaveBeenCalledTimes(1);

    gate.next(pageOf([newest, ...HAMMER_HISTORY], 3));
    gate.complete();
    await settle(view.harness.fixture);
    await flushMicrotasks(4);
    await settle(view.harness.fixture);

    expect(placesIn(view.root)).toEqual(['Warehouse 10 pc', 'Riverside Residences 14 pc']);
    expect(rowsOf(view.root)).toHaveLength(3);
    expect(view.root.querySelector('dialog')).toBeNull();
  });

  it('shows the new item anyway when the newest history cannot be fetched, and the history says so itself', async () => {
    const transfer = stub(() => of(moved));
    const movements = stub(() => of(pageOf(HAMMER_HISTORY)));
    movements.mockReturnValueOnce(of(pageOf(HAMMER_HISTORY)));
    movements.mockReturnValue(
      throwError(
        () =>
          new ApiError({
            status: 500,
            title: 'Something went wrong',
            detail: "We couldn't finish that. Try again in a moment.",
            traceId: 'ref-3',
          }),
      ),
    );
    const view = await open({ api: { transfer, movements } });

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);
    await flushMicrotasks(4);
    await settle(view.harness.fixture);

    expect(placesIn(view.root)).toEqual(['Warehouse 10 pc', 'Riverside Residences 14 pc']);
    expect(view.root.querySelector('dialog')).toBeNull();
    expect(text(view.root, '.split app-api-error-alert')).toContain('Reference: ref-3');
  });

  it('sends the next action with the version of the answer, not the one the page opened with', async () => {
    const transfer = stub(() => of(moved));
    const adjust = stub(() => of(moved));
    const view = await open({ api: { transfer, adjust } });

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);

    buttonNamed(await openMore(view.harness.fixture), 'Count stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'place', 'warehouse');
    type(view.root, 'dialog app-number-input input', '9');
    type(view.root, 'dialog textarea', 'Counted again');
    await submit(view);

    expect(adjust).toHaveBeenCalledWith('item-hammer', expect.objectContaining({ version: 4 }));
  });

  it('goes back to the newest history page after an action taken from a later page', async () => {
    const transfer = stub(() => of(moved));
    const view = await open({
      api: { transfer },
      historyTotal: 60,
      url: '/stock/item-hammer?page=2',
    });
    expect(view.movements).toHaveBeenLastCalledWith('item-hammer', 2, 25);

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);

    expect(view.router.url).toBe('/stock/item-hammer');
    expect(view.movements).toHaveBeenLastCalledWith('item-hammer', 1, 25);
  });

  it('reverses a line from its row: asks why, sends it, and shows the new state', async () => {
    const restored = hammers({ version: 4, balances: [warehouse(24)] });
    const reverse = stub(() => of(restored));
    const view = await open({ api: { reverse } });

    buttonNamed(view.root, 'Reverse').click();
    await settle(view.harness.fixture);
    expect(text(view.root, 'dialog h2')).toBe('Reverse this movement?');
    expect(text(view.root, 'dialog')).toContain(
      'Transfer: 10 pc, Warehouse to Riverside Residences',
    );
    type(view.root, 'dialog textarea', 'Moved to the wrong site');
    await submit(view);

    expect(reverse).toHaveBeenCalledWith(
      'item-hammer',
      'move-transfer',
      expect.objectContaining({ reason: 'Moved to the wrong site', version: 3 }),
    );
    expect(placesIn(view.root)).toEqual(['Warehouse 24 pc']);
    expect(view.movements).toHaveBeenCalledTimes(2);
    expect(view.toast.toasts().at(-1)?.message).toBe('Movement reversed.');
  });

  it('keeps the dialog open and the page as it was when the server refuses', async () => {
    const message = 'Only 14 pc are there, but you asked for 15.';
    const transfer = stub(() => throwError(() => ruleViolation(message)));
    const view = await open({ api: { transfer } });

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '15');
    await submit(view);

    expect(text(view.root, 'dialog app-api-error-alert')).toContain(message);
    expect(placesIn(view.root)).toEqual(['Warehouse 14 pc', 'Riverside Residences 10 pc']);
    expect(view.movements).toHaveBeenCalledTimes(1);
  });

  it('on a conflict, Reload fetches the item and the history again and the dialog sends the fresh version', async () => {
    const fresh = hammers({
      version: 6,
      balances: [warehouse(12), onProject(10)],
      totalQuantity: 22,
    });
    const get = stub(() => of(fresh)).mockReturnValueOnce(of(hammers()));
    const transfer = stub(() => of(moved)).mockReturnValueOnce(throwError(() => conflict()));
    const view = await open({ get, api: { transfer } });

    buttonNamed(view.root, 'Move stock').click();
    await settle(view.harness.fixture);
    await choosePlace(view, 'from', 'warehouse');
    await choosePlace(view, 'to', RIVERSIDE_ID);
    type(view.root, 'dialog app-number-input input', '4');
    await submit(view);
    expect(text(view.root, 'dialog app-api-error-alert')).toContain(
      'Someone else changed this record while you were editing.',
    );

    buttonNamed(view.root, 'Reload item').click();
    await settle(view.harness.fixture);
    await flushMicrotasks(4);
    await settle(view.harness.fixture);

    expect(view.get).toHaveBeenCalledTimes(2);
    expect(view.movements).toHaveBeenCalledTimes(2);
    expect(placesIn(view.root)).toEqual(['Warehouse 12 pc', 'Riverside Residences 10 pc']);
    // The dialog is still open, its alert is gone and it now shows what is really in the warehouse.
    expect(view.root.querySelector('dialog app-api-error-alert .alert')).toBeNull();
    expect(texts(view.root, 'dialog select[formControlName="from"] option')).toContain(
      'Warehouse (12 pc)',
    );

    await submit(view);
    expect(transfer).toHaveBeenLastCalledWith(
      'item-hammer',
      expect.objectContaining({ version: 6 }),
    );
  });

  it('explains what to do first when someone tries to retire an item that still has stock', async () => {
    const view = await open();

    buttonNamed(await openMore(view.harness.fixture), 'Retire item').click();
    await settle(view.harness.fixture);

    expect(text(view.root, 'dialog h2')).toBe('Retire this item?');
    expect(text(view.root, 'dialog app-alert')).toContain('Stock is still on record (24 pc).');
    expect(view.root.querySelector('dialog form')).toBeNull();
  });
});
