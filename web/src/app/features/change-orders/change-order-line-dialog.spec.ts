import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { CostingApi } from '../costing/costing-api';
import { budgetLineFixture, projectFixture, referenceFixture } from '../costing/testing/costing-fixtures';
import { ProjectContext } from '../projects/project-context';
import { ChangeOrderLineDialog } from './change-order-line-dialog';
import { ChangeOrdersApi } from './change-orders-api';
import { changeOrderFixture, lineFixture } from './change-orders.fixtures';
import { ChangeOrder, ChangeOrderLine } from './change-orders.models';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const CONCRETE = budgetLineFixture();
const REBAR = budgetLineFixture({ id: 'bl-2', description: 'Rebar 16mm', quantity: 200, unit: 'kg', unitCostMinor: 7_500 });

const pageOf = (...items: ReturnType<typeof budgetLineFixture>[]) => ({ items, total: items.length, page: 1, pageSize: 20 });

interface Options {
  readonly order?: ChangeOrder;
  readonly line?: ChangeOrderLine | null;
  readonly changes?: Record<string, Mock<Call>>;
  readonly costing?: Record<string, Mock<Call>>;
}

async function open(options: Options = {}) {
  const listBudgetLines = stub(() => of(pageOf(CONCRETE, REBAR)));
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      ProjectContext,
      { provide: ChangeOrdersApi, useValue: { ...options.changes } },
      { provide: CostingApi, useValue: { reference: stub(() => of(referenceFixture())), listBudgetLines, ...options.costing } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
  TestBed.inject(ProjectContext).replace(projectFixture());
  const fixture = TestBed.createComponent(ChangeOrderLineDialog);
  fixture.componentRef.setInput('order', options.order ?? changeOrderFixture({ lines: [], version: 7 }));
  fixture.componentRef.setInput('line', options.line ?? null);
  const saved = vi.fn();
  const dismissed = vi.fn();
  const reloadRequested = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  fixture.componentInstance.dismissed.subscribe(dismissed);
  fixture.componentInstance.reloadRequested.subscribe(reloadRequested);
  await settle(fixture);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, saved, dismissed, reloadRequested, listBudgetLines };
}

/** The radio buttons of a group in the order they are shown (their values are not copied to the page). */
const KINDS = ['Add', 'Revise', 'Omit'];
const VAT = ['Inclusive', 'Exclusive', 'Exempt'];
const LINES = ['bl-1', 'bl-2'];
const radios = (root: HTMLElement, control: string) =>
  Array.from(root.querySelectorAll<HTMLInputElement>(`input[type="radio"][formcontrolname="${control}"]`));
const radio = (root: HTMLElement, control: string, value: string) => {
  const order = control === 'kind' ? KINDS : control === 'vatTreatment' ? VAT : LINES;
  return radios(root, control)[order.indexOf(value)];
};

async function chooseKind(fixture: Awaited<ReturnType<typeof open>>['fixture'], root: HTMLElement, kind: string) {
  radio(root, 'kind', kind)!.click();
  await settle(fixture);
  await settle(fixture);
}

async function pickLine(fixture: Awaited<ReturnType<typeof open>>['fixture'], root: HTMLElement, id: string) {
  radio(root, 'budgetLineId', id)!.click();
  await settle(fixture);
}

function selectValue(root: HTMLElement, control: string, value: string) {
  const select = root.querySelector<HTMLSelectElement>(`select[formcontrolname="${control}"]`)!;
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('ChangeOrderLineDialog', () => {
  it('starts by adding a new budget line and asks for what that line needs', async () => {
    const { root } = await open();

    expect(text(root, 'dialog h2')).toBe('Add a line');
    expect(root.querySelector('input[formcontrolname="description"]')).not.toBeNull();
    expect(root.querySelector('input[formcontrolname="budgetLineId"]')).toBeNull();
  });

  it('adds a new line in the API words, with money in minor units, against the version the person saw', async () => {
    const updated = changeOrderFixture({ version: 8 });
    const addLine = stub(() => of(updated));
    const { fixture, root, saved } = await open({ changes: { addLine } });

    type(root, 'input[formcontrolname="description"]', 'Waterproof membrane');
    selectValue(root, 'itemType', 'Material');
    selectValue(root, 'division', '3');
    await settle(fixture);
    selectValue(root, 'wbsCode', '3300');
    type(root, 'app-number-input input', '40');
    type(root, 'input[formcontrolname="unit"]', 'm²');
    type(root, 'app-money-input input', '850.00');
    radio(root, 'vatTreatment', 'Exclusive')!.click();
    await settle(fixture);
    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(addLine).toHaveBeenCalledWith(
      'co-1',
      expect.objectContaining({
        kind: 'Add',
        description: 'Waterproof membrane',
        itemType: 'Material',
        division: 3,
        wbsCode: '3300',
        quantity: 40,
        unit: 'm²',
        unitCostMinor: 85_000,
        vatTreatment: 'Exclusive',
      }),
      7,
    );
    expect(saved).toHaveBeenCalledWith(updated);
  });

  it('says what is missing and sends nothing when an added line is incomplete', async () => {
    const addLine = stub(() => of(changeOrderFixture()));
    const { fixture, root } = await open({ changes: { addLine } });

    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(addLine).not.toHaveBeenCalled();
    expect(text(root, 'form')).toContain('Enter a description of the item.');
    expect(text(root, 'form')).toContain('Enter the quantity.');
  });

  it('lets a line be revised from the project’s budget lines, starting from what it is now', async () => {
    const reviseLine = stub(() => of(changeOrderFixture({ version: 8 })));
    const { fixture, root, listBudgetLines } = await open({ changes: { addLine: reviseLine } });

    await chooseKind(fixture, root, 'Revise');
    expect(listBudgetLines).toHaveBeenCalled();
    await pickLine(fixture, root, 'bl-2');

    expect(text(root, '.now')).toContain('200 kg');
    const quantity = root.querySelector<HTMLInputElement>('app-number-input input')!;
    expect(quantity.value).toBe('200');

    type(root, 'app-number-input input', '260');
    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(reviseLine).toHaveBeenCalledWith('co-1', { kind: 'Revise', budgetLineId: 'bl-2', quantity: 260, unitCostMinor: 7_500 }, 7);
  });

  it('omits a budget line, and does not offer a line this change order already changes', async () => {
    const addLine = stub(() => of(changeOrderFixture({ version: 8 })));
    const order = changeOrderFixture({ lines: [lineFixture({ id: 'col-9', kind: 'Revise', budgetLineId: 'bl-1' })], version: 7 });
    const { fixture, root } = await open({ order, changes: { addLine } });

    await chooseKind(fixture, root, 'Omit');

    expect(radios(root, 'budgetLineId')).toHaveLength(1);
    expect(text(root, '.picker')).toContain('Rebar 16mm');
    expect(text(root, '.picker')).not.toContain('Ready-mix concrete 4000 psi');
    radios(root, 'budgetLineId')[0]!.click();
    await settle(fixture);
    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(addLine).toHaveBeenCalledWith('co-1', { kind: 'Omit', budgetLineId: 'bl-2' }, 7);
  });

  it('asks the person to choose a budget line before revising or omitting', async () => {
    const addLine = stub(() => of(changeOrderFixture()));
    const { fixture, root } = await open({ changes: { addLine } });
    await chooseKind(fixture, root, 'Omit');

    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(addLine).not.toHaveBeenCalled();
    expect(text(root, 'form')).toContain('Choose the budget line to change.');
  });

  it('edits an existing line with its own values and saves it as a change to that line', async () => {
    const updateLine = stub(() => of(changeOrderFixture({ version: 8 })));
    const existing = lineFixture({ id: 'col-1', kind: 'Revise', budgetLineId: 'bl-1', quantity: 12, unitCostMinor: 50_000 });
    const { fixture, root } = await open({ line: existing, changes: { updateLine }, order: changeOrderFixture({ lines: [existing], version: 7 }) });

    expect(text(root, 'dialog h2')).toBe('Edit line 1');
    type(root, 'app-number-input input', '15');
    buttonNamed(root, 'Save line').click();
    await settle(fixture);

    expect(updateLine).toHaveBeenCalledWith('co-1', 'col-1', { kind: 'Revise', budgetLineId: 'bl-1', quantity: 15, unitCostMinor: 50_000 }, 7);
  });

  it('puts the server’s reason on the field it names and keeps what was typed', async () => {
    const failure = new ApiError({
      status: 422,
      title: 'Some details need your attention',
      detail: 'Check the highlighted fields.',
      code: 'validation_failed',
      errors: { quantity: ['Quantity must be more than zero.'] },
    });
    const addLine = stub(() => throwError(() => failure));
    const { fixture, root, saved } = await open({ changes: { addLine } });
    type(root, 'input[formcontrolname="description"]', 'Waterproof membrane');
    selectValue(root, 'itemType', 'Material');
    type(root, 'app-number-input input', '1');
    type(root, 'input[formcontrolname="unit"]', 'm²');
    type(root, 'app-money-input input', '10.00');
    radio(root, 'vatTreatment', 'Exempt')!.click();
    await settle(fixture);

    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(saved).not.toHaveBeenCalled();
    expect(text(root, 'form')).toContain('Quantity must be more than zero.');
    expect(root.querySelector<HTMLInputElement>('input[formcontrolname="description"]')!.value).toBe('Waterproof membrane');
  });

  it('offers a reload when someone else changed the change order', async () => {
    const conflict = new ApiError({ status: 409, title: 'Someone else changed this', detail: 'Reload to see the latest.', code: 'concurrency_conflict' });
    const addLine = stub(() => throwError(() => conflict));
    const { fixture, root, reloadRequested } = await open({ changes: { addLine } });
    await chooseKind(fixture, root, 'Omit');
    await pickLine(fixture, root, 'bl-2');

    buttonNamed(root, 'Add line').click();
    await settle(fixture);

    expect(text(root, 'app-api-error-alert')).toContain('Reload to see the latest.');
    expect(reloadRequested).not.toHaveBeenCalled();
  });

  it('asks before throwing away a typed line', async () => {
    const { fixture, root, dismissed } = await open();
    type(root, 'input[formcontrolname="description"]', 'Waterproof membrane');
    await settle(fixture);

    buttonNamed(root, 'Cancel').click();
    await settle(fixture);

    expect(dismissed).not.toHaveBeenCalled();
    expect(text(root, '.dialog__discard')).toContain('Discard what you typed?');
  });
});
