import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PlanPage } from './plan-page';
import { ShopPage } from './shop-page';
import { CashPage } from './cash-page';
import { SuppliesPage } from './supplies-page';
import { flushMicrotasks } from '../../testing/dom';
import { LeavePrompt } from '../../core/navigation/leave-prompt';

describe('Shop and subscription screens', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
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
  it('clears the shop leave guard when paging past an open row void form', async () => {
    const f = TestBed.createComponent(ShopPage);
    const c = f.componentInstance;
    const job = {
      id: 'job-1',
      version: 1,
      number: 'JO-00001',
      department: 'Machine shop',
      customer: 'Walk-in',
      description: 'Cut',
      kind: 'Counter',
      stage: 'Open',
      date: c.today,
      quantity: 1,
      unit: 'job',
      unitPriceMinor: 5000,
      discountMinor: 0,
      commissionMinor: 0,
      laborMinor: 0,
      materialsMinor: 0,
      issuedMinor: 0,
      amountMinor: 5000,
      paidMinor: 0,
      pendingMinor: 0,
      outstandingMinor: 5000,
      contributionMinor: 5000,
    };
    http.expectOne('/api/shop/jobs').flush({ items: [job], total: 2 });
    await flushMicrotasks();
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('details form');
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
    const entry = {
      id: 'entry-1',
      version: 1,
      kind: 'Cheque',
      state: 'Pending',
      date: c.today,
      amountMinor: 25000,
      description: 'Acme Builders',
      account: 'Bank',
    };
    http.expectOne('/api/shop/payments').flush({ items: [entry], total: 1 });
    await flushMicrotasks();
    f.detectChanges();

    (f.nativeElement.querySelector('.record button.btn') as HTMLButtonElement).click();
    f.detectChanges();
    const form: HTMLFormElement = f.nativeElement.querySelector('.record form');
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
});
