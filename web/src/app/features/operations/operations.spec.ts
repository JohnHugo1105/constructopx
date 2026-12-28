import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { PlanPage } from './plan-page';
import { ShopPage } from './shop-page';
import { CashPage } from './cash-page';
import { SuppliesPage } from './supplies-page';
import { RegisterControls } from './register-controls';
import { Entries } from './entries';
import { buttonNamed, flushMicrotasks, text, texts } from '../../testing/dom';
import { LeavePrompt } from '../../core/navigation/leave-prompt';
import { Entry, Job } from './operations.models';

/** One job of the machine shop: cut for a walk-in customer, not paid yet. */
const shopJob = (overrides: Partial<Job> = {}): Job => ({
  id: 'job-1',
  version: 1,
  number: 'JO-00001',
  department: 'Machine shop',
  customer: 'Walk-in',
  description: 'Cut',
  kind: 'Counter',
  stage: 'Received',
  date: '2026-11-02',
  due: null,
  promised: null,
  statement: null,
  reference: null,
  notes: null,
  address: null,
  tin: null,
  voidReason: null,
  quantity: 1,
  unit: 'job',
  unitPriceMinor: 5000,
  discountMinor: 0,
  issuedMinor: 0,
  amountMinor: 5000,
  paidMinor: 0,
  pendingMinor: 0,
  outstandingMinor: 5000,
  contributionMinor: 5000,
  ...overrides,
});

const entry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 'entry-1',
  version: 1,
  kind: 'Cheque',
  state: 'Pending',
  date: '2026-11-02',
  due: null,
  amountMinor: 25000,
  description: 'Acme Builders',
  account: 'Bank',
  destination: null,
  department: null,
  payee: null,
  reference: null,
  reason: null,
  postedOn: null,
  reversedOn: null,
  ...overrides,
});

describe('Shop and subscription screens', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'shop', component: ShopPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('opens the job form when Record asks for one, and asks before it takes the place of typed work', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/shop?new=1', ShopPage);
    http.expectOne('/api/shop/jobs').flush({ items: [], total: 0 });
    await flushMicrotasks();
    expect(page.mode()).toBe('New');

    const router = TestBed.inject(Router);
    const leave = TestBed.inject(LeavePrompt);
    const record = async (answer: boolean) => {
      await router.navigate(['/shop'], { queryParams: { new: 1 } });
      leave.answer(answer);
      // The mark is dropped from the address by a second, quiet navigation.
      await vi.waitFor(() => expect(router.url).toBe('/shop'));
    };
    page.selected.set([shopJob()]);
    page.start('Collect');
    harness.detectChanges();
    page.unsaved.set(true);
    await record(false);
    expect(page.mode()).toBe('Collect');
    await record(true);
    expect(page.mode()).toBe('New');
  });
  it('starts with the first job or issue, and offers search only once there is something to find', async () => {
    for (const [page, url, title, action] of [
      [ShopPage, '/api/shop/jobs', 'No jobs yet', 'New job'],
      [SuppliesPage, '/api/supplies/issues', 'Nothing issued yet', 'Issue stock'],
    ] as const) {
      const f = TestBed.createComponent<ShopPage | SuppliesPage>(page);
      http.expectOne(url).flush({ items: [], total: 0 });
      await flushMicrotasks();
      f.detectChanges();
      const root: HTMLElement = f.nativeElement;
      expect(root.querySelector('app-empty-state h2')!.textContent).toBe(title);
      expect(root.querySelector('app-register-controls')).toBeNull();
      expect(texts(root, 'button').filter((label) => label === action)).toHaveLength(1);

      // Nothing that matches is another matter: the search stays, to be changed.
      void f.componentInstance.load({ search: 'zzz' });
      http.expectOne(url + '?search=zzz').flush({ items: [], total: 0 });
      await flushMicrotasks();
      f.detectChanges();
      expect(root.querySelector('app-register-controls')).not.toBeNull();
      expect(root.querySelector('app-empty-state h2')!.textContent).toMatch(/match/);
    }
  });
  it('uses the returned quote, drops stale prices and shows pending payment without granting access', async () => {
    const f = TestBed.createComponent(PlanPage);
    const c = f.componentInstance;
    http.expectOne('/api/subscription').flush({
      features: [{ name: 'Shop', code: 'Shop', monthlyMinor: 14900, included: false }],
      instructions: 'Contact operator',
      active: [],
    });
    await flushMicrotasks();
    c.toggle('Shop');
    const review = c.review();
    const quote = http.expectOne('/api/subscription/quote');
    expect(quote.request.body).toEqual({ modules: ['Shop'], months: 1 });
    quote.flush({ quoteKey: 'first', totalMinor: 14900, months: 1, modules: ['Shop'] });
    await review;
    c.period('3');
    expect(c.quote()).toBeNull();
    const reviewAgain = c.review();
    http
      .expectOne('/api/subscription/quote')
      .flush({ quoteKey: 'second', totalMinor: 44700, months: 3, modules: ['Shop'] });
    await reviewAgain;
    const save = c.request();
    const order = http.expectOne('/api/subscription/orders');
    expect(order.request.body).toEqual({
      quoteKey: 'second',
      modules: ['Shop'],
      months: 3,
      clientRequestId: expect.any(String),
    });
    order.flush({ id: 'order', months: 3, totalMinor: 44700, version: 1 });
    await save;
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Awaiting payment confirmation');
    expect(c.plan()?.active).toEqual([]);
  });
  it('keeps the paid-now form on input error, then sends centavos and the entered account once', async () => {
    const f = TestBed.createComponent(ShopPage);
    const c = f.componentInstance;
    http.expectOne('/api/shop/jobs').flush({ items: [], total: 0 });
    await flushMicrotasks();
    c.start('New');
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('form');
    const field = (key: string) => form.elements.namedItem(key) as HTMLInputElement;
    field('price').value = '9.999';
    field('description').value = 'Cut';
    field('account').value = 'GCash';
    // Typing into the job form makes the page ask before it is left, like every other form in the app.
    expect(c.canLeave()).toBe(true);
    form.dispatchEvent(new Event('input', { bubbles: true }));
    const asked = c.canLeave();
    expect(asked).toBeInstanceOf(Promise);
    TestBed.inject(LeavePrompt).answer(false);
    expect(await asked).toBe(false);
    const send = () => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    send();
    await flushMicrotasks();
    expect(c.error()).toContain('peso');
    expect(field('description').value).toBe('Cut');
    field('price').value = '1,000.01';
    send();
    send();
    const save = http.expectOne('/api/shop/jobs');
    expect(save.request.body).toMatchObject({
      paidInto: 'GCash',
      job: { unitPriceMinor: 100001, description: 'Cut', kind: 'Counter' },
    });
    save.flush({ id: 'one' });
    await flushMicrotasks();
    http.expectOne('/api/shop/jobs').flush({ items: [], total: 0 });
    await flushMicrotasks();
    expect(c.mode()).toBe('Jobs');
    expect(c.canLeave()).toBe(true);
  });
  it('shows server balances and suppresses closing a locked day', async () => {
    const f = TestBed.createComponent(CashPage);
    const date = f.componentInstance.today;
    http.expectOne('/api/cash/day?date=' + date).flush({
      date,
      closedThrough: date,
      netMinor: 1722100,
      collectionsMinor: 1963400,
      expensesMinor: 241300,
      expected: { cashMinor: 1492100, gCashMinor: 230000, bankMinor: 0 },
    });
    await flushMicrotasks();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('17,221.00');
    expect(f.nativeElement.textContent).toContain('Closed through');
    expect(f.nativeElement.textContent).not.toContain('Reconcile and close');
  });
  it('uses the server loan classification and returns the inspected quantity with the original version', async () => {
    const f = TestBed.createComponent(SuppliesPage);
    const c = f.componentInstance;
    const row = {
      id: 'line',
      version: 4,
      loan: true,
      employee: 'Worker',
      item: 'Tool',
      date: c.today,
      quantity: 2,
      outstanding: 1,
    };
    http.expectOne('/api/supplies/issues').flush({ items: [row], total: 1 });
    await flushMicrotasks();
    c.edit.set(row.id);
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('section form');
    (form.elements.namedItem('inspection') as HTMLInputElement).value = 'Usable';
    form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    const save = http.expectOne('/api/supplies/returns');
    expect(save.request.body).toMatchObject({
      id: 'line',
      version: 4,
      quantity: 1,
      inspection: 'Usable',
    });
    save.flush({ id: 'line' });
    await flushMicrotasks();
    http.expectOne('/api/supplies/issues').flush({ items: [], total: 0 });
    await flushMicrotasks();
  });
  it('offers to try again when the jobs or the issues could not be loaded', async () => {
    for (const [page, url] of [
      [ShopPage, '/api/shop/jobs'],
      [SuppliesPage, '/api/supplies/issues'],
    ] as const) {
      const f = TestBed.createComponent<ShopPage | SuppliesPage>(page);
      http.expectOne(url).error(new ProgressEvent('error'));
      await flushMicrotasks();
      f.detectChanges();
      const root: HTMLElement = f.nativeElement;
      expect(root.querySelector('app-alert')).not.toBeNull();

      buttonNamed(root, 'Try again').click();
      http.expectOne(url).flush({ items: [], total: 0, page: 1, pageSize: 25 });
      await flushMicrotasks();
      f.detectChanges();
      expect(root.querySelector('app-alert')).toBeNull();
    }
  });
  it('clears the shop leave guard when paging past an open row void form', async () => {
    const f = TestBed.createComponent(ShopPage);
    const c = f.componentInstance;
    const job = shopJob({ date: c.today });
    http.expectOne('/api/shop/jobs').flush({ items: [job], total: 2 });
    await flushMicrotasks();
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('.void-form');
    form.dispatchEvent(new Event('input', { bubbles: true }));
    expect(c.canLeave()).toBeInstanceOf(Promise);
    TestBed.inject(LeavePrompt).answer(false);

    const page = c.next(2);
    http.expectOne('/api/shop/jobs?page=2').flush({ items: [], total: 2 });
    await page;
    expect(c.canLeave()).toBe(true);
  });
  it('protects typed edits in entry corrections and clears when cancelled', async () => {
    const f = TestBed.createComponent(ShopPage);
    const c = f.componentInstance;
    http.expectOne('/api/shop/jobs').flush({ items: [], total: 0 });
    await flushMicrotasks();
    c.start('Payments');
    f.detectChanges();
    http.expectOne('/api/shop/payments').flush({ items: [entry({ date: c.today })], total: 1 });
    await flushMicrotasks();
    f.detectChanges();

    (f.nativeElement.querySelector('.row-do button') as HTMLButtonElement).click();
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('form.row-form');
    form.dispatchEvent(new Event('input', { bubbles: true }));
    expect(c.canLeave()).toBeInstanceOf(Promise);
    TestBed.inject(LeavePrompt).answer(false);

    (form.querySelector('button[type="button"]') as HTMLButtonElement).click();
    f.detectChanges();
    expect(c.canLeave()).toBe(true);
  });
  it('ignores stock-picker searches for unsaved work while guarding typed issue fields', async () => {
    const f = TestBed.createComponent(SuppliesPage);
    const c = f.componentInstance;
    http.expectOne('/api/supplies/issues').flush({ items: [], total: 0 });
    await flushMicrotasks();
    c.adding.set(true);
    f.detectChanges();
    http.expectOne('/api/supplies/employees?search=&page=1').flush({ items: [], total: 0 });
    http.expectOne('/api/supplies/items?search=&page=1').flush({
      items: [{ id: 'item-1', name: 'Hammer', loan: true }],
      total: 1,
    });
    await flushMicrotasks();
    f.detectChanges();

    const search = f.nativeElement.querySelector('app-stock-picker input[type="search"]') as HTMLInputElement;
    search.value = 'missing';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(c.canLeave()).toBe(true);

    const select = f.nativeElement.querySelector('select[name="itemId"]') as HTMLSelectElement;
    select.value = 'item-1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    f.detectChanges();
    const dept = f.nativeElement.querySelector('input[name="department"]') as HTMLInputElement;
    dept.value = 'Warehouse';
    dept.dispatchEvent(new Event('input', { bubbles: true }));
    expect(c.canLeave()).toBeInstanceOf(Promise);
    TestBed.inject(LeavePrompt).answer(false);
  });

  it('shows a job as one row that says what is left to pay, and keeps the details one tap away', async () => {
    const f = TestBed.createComponent(ShopPage);
    const c = f.componentInstance;
    http.expectOne('/api/shop/jobs').flush({
      items: [
        shopJob({ date: '2026-11-02', paidMinor: 2000, outstandingMinor: 3000 }),
        shopJob({ id: 'job-2', number: 'JO-00002', outstandingMinor: 0, paidMinor: 5000, stage: 'Released' }),
        shopJob({ id: 'job-3', number: 'JO-00003', kind: 'Internal', outstandingMinor: 0 }),
        shopJob({ id: 'job-4', number: 'JO-00004', kind: 'Account', due: '2026-01-05' }),
      ],
      total: 4,
      page: 1,
      pageSize: 25,
    });
    await flushMicrotasks();
    f.detectChanges();
    const root: HTMLElement = f.nativeElement;

    expect(text(root, '#jobs-heading')).toBe('4 jobs');
    expect(texts(root, '.list-row__sub')[0]).toBe('JO-00001, Walk-in, 2 Nov 2026');
    expect(texts(root, '.list-row__note')).toEqual([
      '₱30.00 owed',
      'paid',
      'internal work',
      '₱50.00 overdue',
    ]);
    // Only a job that owes something takes a payment, and a finished one has no next stage.
    const steps = Array.from(root.querySelectorAll('.list-fold__body > .cluster')).map((row) =>
      texts(row, 'button'),
    );
    expect(steps).toEqual([
      ['Take payment', 'Mark in progress'],
      [],
      ['Mark in progress'],
      ['Take payment', 'Mark in progress', 'Create billing request'],
    ]);
    expect(c.busy()).toBe(false);
  });

  it('collects several jobs together, for one customer at a time', async () => {
    const f = TestBed.createComponent(ShopPage);
    http.expectOne('/api/shop/jobs').flush({
      items: [
        shopJob({ kind: 'Account', customer: 'Acme' }),
        shopJob({ id: 'job-2', number: 'JO-00002', kind: 'Account', customer: 'Acme' }),
        shopJob({ id: 'job-3', number: 'JO-00003', kind: 'Account', customer: 'Northshore' }),
        shopJob({ id: 'job-4', number: 'JO-00004', customer: 'Acme', outstandingMinor: 0 }),
      ],
      total: 4,
      page: 1,
      pageSize: 25,
    });
    await flushMicrotasks();
    f.detectChanges();
    const root: HTMLElement = f.nativeElement;

    buttonNamed(root, 'Bill or collect several').click();
    f.detectChanges();
    const ticks = () => Array.from(root.querySelectorAll<HTMLInputElement>('.rows input.tick'));
    // A paid job has nothing to bill or collect.
    expect(ticks()).toHaveLength(3);
    expect(root.querySelector('.action-bar')).toBeNull();

    ticks()[0]!.click();
    f.detectChanges();
    expect(ticks().map((tick) => tick.disabled)).toEqual([false, false, true]);
    ticks()[1]!.click();
    f.detectChanges();
    expect(text(root, '.action-bar__text')).toBe('2 jobs of Acme');
    expect(texts(root, '.action-bar button')).toEqual(['Create billing request', 'Take payment']);

    buttonNamed(root, 'Cancel').click();
    f.detectChanges();
    expect(root.querySelector('.action-bar')).toBeNull();
    expect(text(root, '#jobs-heading')).toBe('4 jobs');
  });

  it('says a state on a payment only when it is worth saying, in the words of what it is', async () => {
    const f = TestBed.createComponent(Entries);
    f.componentRef.setInput('shop', true);
    f.detectChanges();
    http.expectOne('/api/shop/payments').flush({
      items: [
        entry({ kind: 'Collection', state: 'Posted', account: 'Cash', reference: 'OR-77' }),
        entry({ id: 'entry-2', due: '2026-11-05' }),
        entry({ id: 'entry-3', state: 'Posted', postedOn: '2026-11-06' }),
        entry({ id: 'entry-4', state: 'Returned', reason: 'No funds', reversedOn: '2026-11-07' }),
      ],
      total: 4,
      page: 1,
      pageSize: 25,
    });
    await flushMicrotasks();
    f.detectChanges();
    const rows = Array.from((f.nativeElement as HTMLElement).querySelectorAll('.rows > li'));

    expect(rows.map((row) => text(row, 'app-status-chip'))).toEqual([
      '',
      'Not cleared yet',
      'Cleared',
      'Returned',
    ]);
    expect(texts(rows[0]!, '.list-row__sub')).toEqual(['Customer payment, 2 Nov 2026, Cash', 'OR-77']);
    expect(texts(rows[1]!, '.list-row__sub')).toEqual(['Cheque, 2 Nov 2026, Bank', 'Due 5 Nov 2026']);
    expect(texts(rows[2]!, '.list-row__sub').at(-1)).toBe('Recorded as paid 6 Nov 2026');
    expect(texts(rows[3]!, '.list-row__sub').at(-1)).toBe('7 Nov 2026: No funds');
    // What a row can still take opens under it; a returned cheque takes nothing.
    expect(rows.map((row) => texts(row, '.row-do button'))).toEqual([
      ['Correct entry'],
      ['Review cheque'],
      ['Correct entry'],
      [],
    ]);
  });
});

describe('RegisterControls', () => {
  async function controls(query: Record<string, unknown>, busy = false) {
    TestBed.configureTestingModule({});
    const f = TestBed.createComponent(RegisterControls);
    f.componentRef.setInput('hint', 'Customer, job or bill');
    f.componentRef.setInput('query', query);
    f.componentRef.setInput('busy', busy);
    const asked = vi.fn();
    f.componentInstance.changed.subscribe(asked);
    f.detectChanges();
    await f.whenStable();
    return { f, root: f.nativeElement as HTMLElement, asked };
  }

  it('keeps what was asked while the list is loading, and asks it once when it has loaded', async () => {
    const { f, root, asked } = await controls({ search: 'acme', page: 3 }, true);

    buttonNamed(root, 'Open only').click();
    await f.whenStable();
    expect(asked).not.toHaveBeenCalled();

    f.componentRef.setInput('busy', false);
    f.detectChanges();
    await f.whenStable();
    // A narrower list starts on its first page and keeps the search.
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith({ search: 'acme', open: true, page: 1 });
  });

  it('leaves out what is cleared again', async () => {
    const { f, root, asked } = await controls({ open: true, from: '2026-11-01' });

    expect(text(root, '.filter-chip--set')).toBe('From 1 Nov 2026');
    buttonNamed(root, 'All').click();
    await f.whenStable();
    expect(asked).toHaveBeenCalledWith({ from: '2026-11-01', page: 1 });
  });

  it('keeps the dates behind one button, which then says which dates are shown', async () => {
    const { f, root, asked } = await controls({ page: 1 });
    const chip = buttonNamed(root, 'Dates');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('form')).toBeNull();

    chip.click();
    f.detectChanges();
    const form = root.querySelector('form')!;
    (form.elements.namedItem('from') as HTMLInputElement).value = '2026-12-01';
    form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await f.whenStable();
    f.detectChanges();

    expect(asked).toHaveBeenCalledWith({ from: '2026-12-01', page: 1 });
    expect(root.querySelector('form')).toBeNull();
    f.componentRef.setInput('query', { from: '2026-12-01', page: 1 });
    f.detectChanges();
    expect(chip.textContent).toContain('From 1 Dec 2026');
  });
});
