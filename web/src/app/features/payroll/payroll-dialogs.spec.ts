import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { ApproveRunDialog } from './approve-run-dialog';
import { DeductionsDialog } from './deductions-dialog';
import { PayrollApi } from './payroll-api';
import { line, manual, run, statutory } from './payroll.fixtures';
import { PayrollLine, PayrollRun } from './payroll.models';
import { VoidRunDialog } from './void-run-dialog';

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const refusal = (status: number, code: string, detail: string) =>
  new ApiError({ status, title: 'Not allowed', detail, code });

async function prepare(api: Record<string, Mock<Call>>) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), { provide: PayrollApi, useValue: api }],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController));
}

async function approve(current: PayrollRun, api: Record<string, Mock<Call>> = {}) {
  await prepare(api);
  const fixture = TestBed.createComponent(ApproveRunDialog);
  fixture.componentRef.setInput('run', current);
  const approved = vi.fn();
  const dismissed = vi.fn();
  const reloaded = vi.fn();
  fixture.componentInstance.approved.subscribe(approved);
  fixture.componentInstance.dismissed.subscribe(dismissed);
  fixture.componentInstance.reloaded.subscribe(reloaded);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, approved, dismissed, reloaded };
}

describe('ApproveRunDialog', () => {
  it('says what approving does and where the labor cost goes, with each project’s share and the total', async () => {
    const { root } = await approve(run());

    expect(text(root, 'dialog h2')).toBe('Approve this payroll?');
    expect(text(root, '.confirm-message')).toBe('₱12,475.00 goes to 2 workers. The labor cost is added to:');
    expect(texts(root, '.postings__row')).toEqual([
      'Harbour Annex₱4,000.00',
      'Riverside Residences₱4,312.50',
      'Riverside Residences, Tower A₱4,312.50',
      'Total added to cost₱12,625.00',
    ]);
    expect(text(root, '.postings__note')).toContain('void this payroll and prepare it again');
    expect(text(root, '.postings__note')).toContain('No money moves yet.');
  });

  it('approves the version the person saw, and hands back the approved run', async () => {
    const done = run({ status: 'Approved', version: 3 });
    const approveCall = stub(() => of(done));
    const { fixture, root, approved } = await approve(run({ version: 2 }), { approve: approveCall });

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);

    expect(approveCall).toHaveBeenCalledWith('run1', 2);
    expect(approved).toHaveBeenCalledWith(done);
  });

  it('stays open with a way to reload when someone else changed the run', async () => {
    const approveCall = stub(() => throwError(() => refusal(409, 'concurrency_conflict', 'Reload to see the latest.')));
    const { fixture, root, approved, reloaded } = await approve(run(), { approve: approveCall });

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);

    expect(approved).not.toHaveBeenCalled();
    expect(text(root, 'app-api-error-alert')).toContain('Reload to see the latest.');
    buttonNamed(root, 'Reload payroll').click();
    expect(reloaded).toHaveBeenCalledOnce();
  });

  it('does not approve twice on a double tap while it is working', async () => {
    const never = new Observable<PayrollRun>(() => undefined);
    const approveCall = stub(() => never);
    const { fixture, root } = await approve(run(), { approve: approveCall });

    buttonNamed(root, 'Approve payroll').click();
    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);

    expect(approveCall).toHaveBeenCalledOnce();
  });

  it('closes without approving on Cancel', async () => {
    const approveCall = stub(() => of(run()));
    const { fixture, root, dismissed } = await approve(run(), { approve: approveCall });

    buttonNamed(root, 'Cancel').click();
    await settle(fixture);

    expect(dismissed).toHaveBeenCalledOnce();
    expect(approveCall).not.toHaveBeenCalled();
  });
});

async function voidRun(current: PayrollRun, api: Record<string, Mock<Call>> = {}) {
  await prepare(api);
  const fixture = TestBed.createComponent(VoidRunDialog);
  fixture.componentRef.setInput('run', current);
  const voided = vi.fn();
  fixture.componentInstance.voided.subscribe(voided);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, voided };
}

describe('VoidRunDialog', () => {
  it('tells a draft’s owner it only releases the attendance', async () => {
    const { root } = await voidRun(run());

    expect(text(root, 'dialog')).toContain('releases its attendance');
    expect(root.querySelector('.postings')).toBeNull();
  });

  it('tells the owner of an approved payroll which labor cost is reversed, project by project', async () => {
    const { root } = await voidRun(run({ status: 'Approved' }));

    expect(text(root, 'dialog')).toContain('reverses the labor cost');
    expect(texts(root, '.postings__row')).toEqual([
      'Harbour Annex₱4,000.00',
      'Riverside Residences₱4,312.50',
      'Riverside Residences, Tower A₱4,312.50',
    ]);
  });

  it('needs a reason, and voids the version the person saw with it', async () => {
    const voidCall = stub(() => of(run({ status: 'Voided' })));
    const { fixture, root, voided } = await voidRun(run({ version: 5 }), { void: voidCall });

    buttonNamed(root, 'Void payroll').click();
    await settle(fixture);
    expect(voidCall).not.toHaveBeenCalled();
    expect(text(root, '.field__error')).toContain('Say why the payroll is being voided.');

    type(root, 'textarea, input[type="text"]', 'Prepared by mistake');
    buttonNamed(root, 'Void payroll').click();
    await settle(fixture);

    expect(voidCall).toHaveBeenCalledWith('run1', 'Prepared by mistake', 5);
    expect(voided).toHaveBeenCalledOnce();
  });
});

async function deductions(worker: PayrollLine, api: Record<string, Mock<Call>> = {}) {
  await prepare(api);
  const fixture = TestBed.createComponent(DeductionsDialog);
  fixture.componentRef.setInput('run', run({ version: 4 }));
  fixture.componentRef.setInput('line', worker);
  const saved = vi.fn();
  const dismissed = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  fixture.componentInstance.dismissed.subscribe(dismissed);
  await settle(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, saved, dismissed };
}

describe('DeductionsDialog', () => {
  const withSss = line({
    deductions: [manual('m1', 'Cash advance', 50000), statutory('s1', 'Sss', 16667)],
    deductionsMinor: 66667,
  });

  it('edits only the deductions typed by hand, and lists the calculated ones as they stand', async () => {
    const { root } = await deductions(withSss);

    expect(root.querySelectorAll('.row')).toHaveLength(1);
    expect(root.querySelector<HTMLInputElement>('input[formcontrolname="description"]')!.value).toBe('Cash advance');
    expect(text(root, '.calculated__list')).toContain('SSS contribution');
    expect(text(root, '.calculated__list')).toContain('₱166.67');
  });

  it('adds and removes a row', async () => {
    const { fixture, root } = await deductions(line());

    expect(text(root, 'dialog')).toContain('No deductions.');
    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);
    expect(root.querySelectorAll('.row')).toHaveLength(1);

    buttonNamed(root, 'Remove deduction 1').click();
    await settle(fixture);
    expect(root.querySelectorAll('.row')).toHaveLength(0);
  });

  it('saves the rows in minor units against the version the person saw', async () => {
    const updated = run({ version: 5 });
    const setDeductions = stub(() => of(updated));
    const { fixture, root, saved } = await deductions(line(), { setDeductions });
    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);

    type(root, 'input[formcontrolname="description"]', 'Tool loan');
    type(root, 'app-money-input input', '250.00');
    buttonNamed(root, 'Save deductions').click();
    await settle(fixture);

    expect(setDeductions).toHaveBeenCalledWith('run1', 'w1', [{ description: 'Tool loan', amountMinor: 25000 }], 4);
    expect(saved).toHaveBeenCalledWith(updated);
  });

  it('drops a row left completely blank, but asks about a half-filled one', async () => {
    const setDeductions = stub(() => of(run()));
    const { fixture, root } = await deductions(line(), { setDeductions });
    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);
    buttonNamed(root, 'Save deductions').click();
    await settle(fixture);
    expect(setDeductions).toHaveBeenCalledWith('run1', 'w1', [], 4);

    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);
    type(root, 'input[formcontrolname="description"]', 'Tool loan');
    buttonNamed(root, 'Save deductions').click();
    await settle(fixture);
    expect(setDeductions).toHaveBeenCalledOnce();
    expect(text(root, '.field__error')).toContain('Enter the amount.');
  });

  it('shows the API’s reason when a deduction breaks a rule, and keeps what was typed', async () => {
    const failure = new ApiError({
      status: 422,
      title: 'Some details need your attention',
      detail: 'Check the highlighted fields.',
      code: 'validation_failed',
      errors: { deductions: ['Juan Dela Cruz: deductions cannot be more than the pay.'] },
    });
    const setDeductions = stub(() => throwError(() => failure));
    const { fixture, root, saved } = await deductions(line(), { setDeductions });
    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);
    type(root, 'input[formcontrolname="description"]', 'Tool loan');
    type(root, 'app-money-input input', '99,999.00');

    buttonNamed(root, 'Save deductions').click();
    await settle(fixture);

    expect(saved).not.toHaveBeenCalled();
    expect(text(root, 'app-alert')).toContain('deductions cannot be more than the pay');
    expect(root.querySelector<HTMLInputElement>('input[formcontrolname="description"]')!.value).toBe('Tool loan');
  });

  it('asks before throwing away typed work, but closes at once when nothing changed', async () => {
    const { fixture, root, dismissed } = await deductions(line());

    buttonNamed(root, 'Cancel').click();
    await settle(fixture);
    expect(dismissed).toHaveBeenCalledOnce();
  });

  it('asks "Discard what you typed?" once a row has been typed', async () => {
    const { fixture, root, dismissed } = await deductions(line());
    buttonNamed(root, 'Add a deduction').click();
    await settle(fixture);
    type(root, 'input[formcontrolname="description"]', 'Tool loan');
    await settle(fixture);

    buttonNamed(root, 'Cancel').click();
    await settle(fixture);

    expect(dismissed).not.toHaveBeenCalled();
    expect(text(root, '.dialog__discard')).toContain('Discard what you typed?');
  });
});
