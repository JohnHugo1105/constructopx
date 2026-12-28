import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { PageTitleState } from '../../core/layout/page-title-state';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { buttonNamed, openMore, settle, stepsOf, text, texts, type } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { conflict, ruleViolation, validationError } from '../workforce/workforce.fixtures';
import { PayrollApi } from './payroll-api';
import { PayrollRunPage } from './payroll-run-page';
import { line, manual, run, statutory as statutoryDeduction } from './payroll.fixtures';
import { PayrollRun } from './payroll.models';
import { StatutoryApi } from './statutory-api';
import { PayrollStatutory, StatutoryStatus } from './statutory.models';

const allSetUp = (): StatutoryStatus => ({
  today: '2026-11-01',
  agencies: (['Sss', 'PhilHealth', 'PagIbig', 'WithholdingTax'] as const).map((agency) => ({
    agency,
    label: agency,
    state: 'Available' as const,
    message: 'Worked out.',
    fallback: null,
    scheduleId: `t-${agency}`,
    scheduleName: 'Artificial test table',
    effectiveFrom: '2026-01-01',
  })),
});

const noRemittance = (runId: string): PayrollStatutory => ({
  runId,
  status: 'Draft',
  runsPerMonth: 2,
  totalEmployeeMinor: 0,
  totalEmployerMinor: 0,
  totalToRemitMinor: 0,
  agencies: [],
});

type Call = (...args: unknown[]) => Observable<unknown>;
const stub = (implementation: Call): Mock<Call> => vi.fn<Call>(implementation);

const READER = [Permission.projectsRead, Permission.workforceRead, Permission.payrollRead];
const PREPARER = [...READER, Permission.payrollRun];
const APPROVER = [...PREPARER, Permission.payrollApprove];

const approved = (): PayrollRun =>
  run({
    status: 'Approved',
    approvedByName: 'Alma Accountant',
    approvedAtUtc: '2026-11-01T09:00:00Z',
    version: 3,
  });

async function open(
  current: PayrollRun,
  permissions: readonly string[],
  api: Record<string, Mock<Call>> = {},
  statutoryApi: Record<string, Mock<Call>> = {},
  wide = true,
) {
  const get = stub(() => of(current));
  const statutory = {
    status: stub(() => of(allSetUp())),
    runStatutory: stub(() => of(noRemittance(current.id))),
    ...statutoryApi,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'payroll/:id', component: PayrollRunPage }],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PayrollApi, useValue: { get, ...api } },
      { provide: StatutoryApi, useValue: statutory },
      { provide: Viewport, useValue: { isTablet: signal(wide), isDesktop: signal(wide) } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions,
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/payroll/${current.id}`, PayrollRunPage);
  await settle(harness.fixture);
  return {
    harness,
    fixture: harness.fixture,
    root: harness.fixture.nativeElement as HTMLElement,
    get,
  };
}

const statusOf = (root: HTMLElement) => text(root, '.verdict app-status-chip');
/** Void payroll sits under More, away from the main action. */
async function voidFromMenu(fixture: ComponentFixture<unknown>): Promise<void> {
  buttonNamed(await openMore(fixture), 'Void payroll').click();
  await settle(fixture);
}

describe('PayrollRunPage start-up requests', () => {
  it('asks for the set-up status and the contributions together once the run is read, not one after the other', async () => {
    // The status answer never arrives: if the figures waited for it they would never be asked for.
    const status = stub(() => new Subject<never>());
    const runStatutory = stub(() => of(noRemittance(run().id)));
    const { get } = await open(run(), READER, {}, { status, runStatutory });

    expect(get).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledTimes(1);
    expect(runStatutory).toHaveBeenCalledTimes(1);
  });
});

describe('PayrollRunPage figures', () => {
  it('shows the period, the state and the API’s totals, formatted in the company currency', async () => {
    const { root } = await open(run(), READER);

    expect(statusOf(root)).toBe('Draft');
    expect(text(root, '.verdict .cluster .text-muted')).toBe('Net pay for 2 workers');
    expect(text(root, '.verdict__amount')).toBe('₱12,475.00');
    expect(texts(root, '.verdict .sum-list > div')).toEqual([
      'Gross pay₱12,625.00',
      'Deductions-₱150.00',
    ]);
    expect(texts(root, '.history li')[0]).toContain('Prepared by Hannah HR-Officer');
    const rows = root.querySelectorAll('tbody tr');
    expect(text(rows[0]!, 'th button')).toBe('Juan Dela Cruz');
    expect(text(rows[0]!, 'th .cell-sub')).toBe('W-001, Foreman');
    expect(texts(rows[0]!, 'td')).toEqual([
      '80 h + 4 h overtime',
      '₱8,625.00',
      '₱0.00',
      '₱8,625.00',
    ]);
    expect(texts(rows[1]!, 'td').slice(1)).toEqual(['₱4,000.00', '₱150.00', '₱3,850.00']);
  });

  it('writes no deductions as nothing, not as minus nothing', async () => {
    const { root } = await open(
      run({ totalDeductionsMinor: 0, totalNetMinor: 1262500, lines: [line()] }),
      READER,
    );

    expect(texts(root, '.verdict .sum-list dd')[1]).toBe('₱0.00');
  });

  it('shows where a draft is on its way from the hours to the pay, and drops the way once it is approved', async () => {
    const draft = await open(run(), PREPARER);
    expect(texts(draft.root, 'app-steps li')).toEqual([
      'Hours recorded, done',
      'Prepared by Hannah HR-Officer, done',
      'An accountant approves it',
      'Pay the workers',
      'Remit the contributions',
    ]);
    TestBed.resetTestingModule();

    // Whether the pay went out is not known here, so nothing claims it.
    const done = await open(approved(), PREPARER);
    expect(done.root.querySelector('app-steps')).toBeNull();
  });

  it('lists the workers as rows on a phone, each opening to the same figures and steps', async () => {
    const { root, fixture } = await open(run(), PREPARER, {}, {}, false);

    expect(root.querySelector('table')).toBeNull();
    const [, pedro] = Array.from(root.querySelectorAll<HTMLButtonElement>('.rows button.list-row'));
    expect(text(pedro!, '.list-row__title')).toBe('Pedro Reyes');
    expect(text(pedro!, '.list-row__sub')).toBe('40 h');
    expect(text(pedro!, '.list-row__end b')).toBe('₱3,850.00');
    expect(text(pedro!, '.list-row__note')).toBe('after ₱150.00 off');

    pedro!.click();
    await settle(fixture);
    expect(pedro!.getAttribute('aria-expanded')).toBe('true');
    const opened = root.querySelector('.list-fold__body')!;
    expect(texts(opened, '.sum-list dd')).toEqual(['₱4,000.00', '-₱150.00', '₱3,850.00']);
    expect(texts(opened, 'button')).toContain('Edit deductions');
    // The one next step stays in reach at the bottom of the screen.
    expect(await stepsOf(fixture)).toEqual([
      'Copy link for an accountant',
      'Recalculate payroll',
      'Void payroll',
    ]);
  });

  it('opens a worker to show how the pay is made up, what is deducted and where it is charged', async () => {
    const { root, fixture } = await open(run(), READER);

    root.querySelectorAll<HTMLButtonElement>('tbody button[aria-expanded]')[1]!.click();
    await settle(fixture);

    const detail = root.querySelector('.detail-row')!;
    // Only the parts of the pay that are not zero: this worker has regular pay and nothing else.
    expect(texts(detail, '.detail__pairs dd')).toEqual(['₱4,000.00']);
    expect(texts(detail, 'section[aria-label^="Deductions"] li')).toEqual([
      'SSS contribution ₱150.00',
    ]);
    expect(texts(detail, 'section[aria-label^="Projects"] li')).toEqual([
      'Harbour Annex 40 h₱4,000.00',
    ]);
  });

  it('shows the reason on a voided payroll and offers nothing to do with it', async () => {
    const { root, fixture } = await open(
      run({
        status: 'Voided',
        voidReason: 'Wrong period',
        voidedByName: 'Hannah HR-Officer',
        voidedAtUtc: '2026-11-01T10:00:00Z',
      }),
      APPROVER,
    );

    expect(text(root, '.verdict .meaning')).toBe(
      'It was voided. Its attendance is free to be paid in a new payroll.',
    );
    expect(text(root, '.verdict__reason')).toBe('Reason: Wrong period');
    expect(await stepsOf(fixture)).toEqual([]);
    expect(root.querySelector('.edit-line')).toBeNull();
  });
});

describe('PayrollRunPage who can do what', () => {
  it('lets a preparer enter deductions and void a draft, and tells them an accountant approves', async () => {
    const { root, fixture } = await open(run(), PREPARER);

    expect(root.querySelector('.edit-line')!.getAttribute('aria-label')).toBe(
      'Edit deductions of Juan Dela Cruz',
    );
    expect(text(root, '.meaning')).toContain('ask an accountant to approve this payroll');
    expect(await stepsOf(fixture)).toEqual([
      'Copy link for an accountant',
      'Recalculate payroll',
      'Void payroll',
    ]);
  });

  it('gives an approver the approve button, and says what approving does and does not do', async () => {
    const { root, fixture } = await open(run(), APPROVER);

    expect(buttonNamed(root, 'Approve payroll').className).toContain('primary');
    expect(text(root, '.meaning')).toContain('No money moves from here');
    expect(root.querySelector('app-alert')).toBeNull();
    expect(await stepsOf(fixture)).toEqual([
      'Approve payroll',
      'Recalculate payroll',
      'Void payroll',
    ]);
  });

  it('gives a person who may only read the figures and no action buttons', async () => {
    const { root, fixture } = await open(run(), READER);

    expect(root.querySelector('.edit-line')).toBeNull();
    // They are told what the payroll is waiting for, without being offered it.
    expect(text(root, '.meaning')).toBe('This payroll is waiting for an accountant to approve it.');
    expect(await stepsOf(fixture)).toEqual([]);
  });

  it('lets only an approver void an approved payroll, and offers the register to everyone who reads', async () => {
    const preparer = await open(approved(), PREPARER);
    expect(await stepsOf(preparer.fixture)).toEqual(['Export register', 'Payslips']);
    expect(preparer.root.querySelector('app-alert')).toBeNull();
    TestBed.resetTestingModule();

    const { fixture } = await open(approved(), APPROVER);
    expect(await stepsOf(fixture)).toEqual(['Export register', 'Payslips', 'Void payroll']);
  });

  it('tells an approved payroll that some workers are owed 13th-month pay, and links to prepare it', async () => {
    const { root } = await open({ ...approved(), thirteenthMonthDifferenceWorkers: 1 }, PREPARER);

    const alert = root.querySelector('app-alert')!;
    expect(alert.textContent).toContain(
      'The 13th-month pay for 2026 was paid before this payroll for 1 of its workers. Prepare the 13th-month pay for 2026 again to pay them the difference.',
    );
    expect(alert.querySelector('a')?.getAttribute('href')).toBe(
      '/payroll/thirteenth-month?year=2026',
    );
  });

  it('links the register to the export of this run, as a plain download link without any pay in it', async () => {
    const { root } = await open(approved(), READER);

    const link = root.querySelector<HTMLAnchorElement>('a[download]')!;
    expect(link.textContent?.trim()).toBe('Export register');
    expect(link.getAttribute('href')).toBe('/api/payroll-runs/run1/export');
    // A draft has no register to export yet.
    TestBed.resetTestingModule();
    const draft = await open(run(), READER);
    expect(draft.root.querySelector('a[download]')).toBeNull();
  });
});

describe('PayrollRunPage approving', () => {
  it('names what approving does: the projects and the amount each is charged, and the total', async () => {
    const { root, fixture } = await open(run(), APPROVER);

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);

    const dialog = root.querySelector('app-approve-run-dialog')!;
    expect(text(dialog, '.dialog__title')).toBe('Approve this payroll?');
    expect(text(dialog, '.confirm-message')).toBe(
      '₱12,475.00 goes to 2 workers. The labor cost is added to:',
    );
    expect(texts(dialog, '.postings__row')).toEqual([
      'Harbour Annex₱4,000.00',
      'Riverside Residences₱4,312.50',
      'Riverside Residences, Tower A₱4,312.50',
      'Total added to cost₱12,625.00',
    ]);
    expect(texts(dialog, '.postings__note p')).toEqual([
      'The hours and amounts become final. To change them later, void this payroll and prepare it again.',
      'No money moves yet. You release the pay from your bank.',
    ]);
  });

  it('approves the version the person opened, then shows the approved payroll', async () => {
    const approve = stub(() => of(approved()));
    const { root, fixture } = await open(run({ version: 2 }), APPROVER, { approve });

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);
    buttonNamed(root.querySelector('app-approve-run-dialog')!, 'Approve payroll').click();
    await settle(fixture);

    expect(approve).toHaveBeenCalledWith('run1', 2);
    expect(root.querySelector('app-approve-run-dialog')).toBeNull();
    expect(statusOf(root)).toBe('Approved');
    expect(await stepsOf(fixture)).toEqual(['Export register', 'Payslips', 'Void payroll']);
  });

  it('keeps the dialog open on a refusal, says it in the API’s words and offers to reload', async () => {
    const approve = stub(() =>
      throwError(() => ruleViolation('This payroll is already approved.')),
    );
    const { root, fixture, get } = await open(run(), APPROVER, { approve });

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);
    const dialog = () => root.querySelector('app-approve-run-dialog')!;
    buttonNamed(dialog(), 'Approve payroll').click();
    await settle(fixture);

    expect(dialog()).not.toBeNull();
    expect(text(dialog(), 'app-api-error-alert')).toContain('This payroll is already approved.');
    expect(root.querySelector('app-approve-run-dialog dialog[open]')).not.toBeNull();

    get.mockReturnValue(of(approved()));
    buttonNamed(dialog(), 'Reload payroll').click();
    await settle(fixture);

    expect(get).toHaveBeenCalledTimes(2);
    expect(root.querySelector('app-approve-run-dialog')).toBeNull();
    expect(statusOf(root)).toBe('Approved');
  });

  it('offers the same reload when someone else changed the payroll first', async () => {
    const approve = stub(() => throwError(() => conflict()));
    const { root, fixture } = await open(run(), APPROVER, { approve });

    buttonNamed(root, 'Approve payroll').click();
    await settle(fixture);
    buttonNamed(root.querySelector('app-approve-run-dialog')!, 'Approve payroll').click();
    await settle(fixture);

    expect(text(root, 'app-approve-run-dialog app-api-error-alert')).toContain(
      'Someone else changed this record',
    );
    expect(texts(root, 'app-approve-run-dialog app-api-error-alert button')).toEqual([
      'Reload payroll',
    ]);
  });
});

describe('PayrollRunPage voiding', () => {
  it('says a draft only releases its attendance, and asks for a reason', async () => {
    const voidRun = stub(() => of(run({ status: 'Voided', voidReason: 'Prepared by mistake' })));
    const { root, fixture } = await open(run(), PREPARER, { void: voidRun });

    await voidFromMenu(fixture);
    const dialog = root.querySelector('app-void-run-dialog')!;
    expect(text(dialog, '.dialog__body p')).toBe(
      'Voiding this draft releases its attendance so it can be paid in a new payroll. The draft stays on record.',
    );
    expect(dialog.querySelector('.postings')).toBeNull();

    buttonNamed(dialog, 'Void payroll').click();
    await settle(fixture);
    expect(voidRun).not.toHaveBeenCalled();
    expect(text(dialog, '.field__error')).toBe('Say why the payroll is being voided.');

    type(dialog, 'textarea', 'Prepared by mistake');
    buttonNamed(dialog, 'Void payroll').click();
    await settle(fixture);

    expect(voidRun).toHaveBeenCalledWith('run1', 'Prepared by mistake', 2);
    expect(statusOf(root)).toBe('Voided');
    expect(await stepsOf(fixture)).toEqual([]);
  });

  it('says an approved payroll also reverses the labor cost already posted, and to which projects', async () => {
    const { root, fixture } = await open(approved(), APPROVER);

    await voidFromMenu(fixture);

    const dialog = root.querySelector('app-void-run-dialog')!;
    expect(text(dialog, '.dialog__body p')).toBe(
      'Voiding an approved payroll unlocks the attendance and reverses the labor cost posted to the projects:',
    );
    expect(texts(dialog, '.postings__row')).toEqual([
      'Harbour Annex₱4,000.00',
      'Riverside Residences₱4,312.50',
      'Riverside Residences, Tower A₱4,312.50',
    ]);
  });

  it('shows a stale version as a reload, not as a failure', async () => {
    const voidRun = stub(() => throwError(() => conflict()));
    const { root, fixture } = await open(run(), PREPARER, { void: voidRun });

    await voidFromMenu(fixture);
    const dialog = root.querySelector('app-void-run-dialog')!;
    type(dialog, 'textarea', 'Wrong period');
    buttonNamed(dialog, 'Void payroll').click();
    await settle(fixture);

    expect(texts(dialog, 'app-api-error-alert button')).toEqual(['Reload payroll']);
  });
});

describe('PayrollRunPage deductions', () => {
  it('opens with the worker’s deductions, and sends what is typed in centavos with the run’s version', async () => {
    const setDeductions = stub(() => of(run({ version: 3 })));
    const { root, fixture } = await open(run({ version: 2 }), PREPARER, { setDeductions });

    root.querySelector<HTMLButtonElement>('.edit-line')!.click();
    await settle(fixture);
    const dialog = root.querySelector('app-deductions-dialog')!;
    expect(text(dialog, '.dialog__body p')).toContain(
      'Juan Dela Cruz earned ₱8,625.00 in this payroll.',
    );
    expect(text(dialog, '.dialog__body p:nth-of-type(2)')).toContain(
      'Contributions and tax without a table are entered here',
    );
    expect(dialog.querySelectorAll('.row')).toHaveLength(0);

    buttonNamed(dialog, 'Add a deduction').click();
    await settle(fixture);
    type(dialog, '[formControlName="description"]', ' PhilHealth ');
    type(dialog, 'app-money-input input', '1,250.50');
    buttonNamed(dialog, 'Save deductions').click();
    await settle(fixture);

    expect(setDeductions).toHaveBeenCalledWith(
      'run1',
      'w1',
      [{ description: 'PhilHealth', amountMinor: 125050 }],
      2,
    );
    expect(root.querySelector('app-deductions-dialog')).toBeNull();
  });

  it('shows the API’s refusal when deductions are more than the pay, and keeps what was typed', async () => {
    const setDeductions = stub(() =>
      throwError(() =>
        validationError({
          deductions: ['Deductions for Juan Dela Cruz are more than the pay. Check the amounts.'],
        }),
      ),
    );
    const { root, fixture } = await open(run(), PREPARER, { setDeductions });

    root.querySelector<HTMLButtonElement>('.edit-line')!.click();
    await settle(fixture);
    const dialog = root.querySelector('app-deductions-dialog')!;
    buttonNamed(dialog, 'Add a deduction').click();
    await settle(fixture);
    type(dialog, '[formControlName="description"]', 'Advance');
    type(dialog, 'app-money-input input', '99999');
    buttonNamed(dialog, 'Save deductions').click();
    await settle(fixture);

    expect(text(dialog, 'app-alert .alert__title')).toBe("The deductions couldn't be saved");
    expect(text(dialog, 'app-alert')).toContain(
      'Deductions for Juan Dela Cruz are more than the pay.',
    );
    expect(dialog.querySelector<HTMLInputElement>('app-money-input input')!.value).toBe('99999');
    expect(root.querySelector('app-deductions-dialog dialog[open]')).not.toBeNull();
  });

  it('asks for what is missing in a half-filled row before sending anything', async () => {
    const setDeductions = stub(() => of(run()));
    const { root, fixture } = await open(run(), PREPARER, { setDeductions });

    root.querySelector<HTMLButtonElement>('.edit-line')!.click();
    await settle(fixture);
    const dialog = root.querySelector('app-deductions-dialog')!;
    buttonNamed(dialog, 'Add a deduction').click();
    await settle(fixture);
    type(dialog, 'app-money-input input', '100');
    buttonNamed(dialog, 'Save deductions').click();
    await settle(fixture);

    expect(setDeductions).not.toHaveBeenCalled();
    expect(text(dialog, '.field__error')).toBe(
      'Describe the deduction, for example SSS contribution.',
    );
  });
});

describe('PayrollRunPage contributions and tax', () => {
  // Artificial figures: 166.67 SSS (employer 222.23) and 25.77 tax, the SSS one adjusted from 150.00 with a reason.
  const withStatutory = (overrides: Partial<PayrollRun> = {}): PayrollRun =>
    run({
      lines: [
        line({
          deductions: [
            statutoryDeduction('s1', 'Sss', 16667, {
              employerShareMinor: 22223,
              calculatedMinor: 15000,
              isAdjusted: true,
              adjustmentReason: 'Agency statement',
            }),
            statutoryDeduction('s2', 'WithholdingTax', 2577, { isLimited: true }),
            manual('m1', 'Cash advance', 10000),
          ],
          employerSharesMinor: 22223,
          statutoryLimited: true,
        }),
      ],
      ...overrides,
    });

  const remittance = (runId: string): PayrollStatutory => ({
    runId,
    status: 'Draft',
    runsPerMonth: 2,
    totalEmployeeMinor: 19244,
    totalEmployerMinor: 22223,
    totalToRemitMinor: 41467,
    agencies: [
      {
        agency: 'Sss',
        label: 'SSS',
        scheduleNames: ['Artificial test table'],
        workerCount: 1,
        employeeMinor: 16667,
        employerMinor: 22223,
        toRemitMinor: 38890,
        adjustedCount: 1,
        limitedCount: 0,
      },
      {
        agency: 'WithholdingTax',
        label: 'Withholding tax',
        scheduleNames: ['Artificial test table'],
        workerCount: 1,
        employeeMinor: 2577,
        employerMinor: 0,
        toRemitMinor: 2577,
        adjustedCount: 0,
        limitedCount: 1,
      },
    ],
  });

  it('says for each agency what was not calculated, and only on a draft', async () => {
    const status = allSetUp();
    const needsSss: StatutoryStatus = {
      ...status,
      agencies: status.agencies.map((agency) =>
        agency.agency === 'Sss'
          ? {
              ...agency,
              state: 'NeedsSetup' as const,
              message: 'SSS contributions were not calculated because no SSS table is set up.',
              fallback: 'Enter them as deductions, or ask an accountant to set the table up.',
            }
          : agency,
      ),
    };

    const draft = await open(run(), PREPARER, {}, { status: stub(() => of(needsSss)) });
    expect(text(draft.root, 'app-alert .alert__title')).toBe(
      'Some contributions are not calculated',
    );
    expect(texts(draft.root, 'app-alert .alert__text p')).toEqual([
      'SSS contributions were not calculated because no SSS table is set up. Enter them as deductions, or ask an accountant to set the table up.',
    ]);
    // Only someone who keeps the tables is led to them.
    expect(draft.root.querySelector('app-alert a')).toBeNull();
    TestBed.resetTestingModule();

    const done = await open(approved(), APPROVER, {}, { status: stub(() => of(needsSss)) });
    expect(done.root.querySelector('app-alert')).toBeNull();
  });

  it('shows where each deduction came from, the employer share and the limit, and adjusts one with a reason', async () => {
    const adjust = stub(() => of(withStatutory({ version: 3 })));
    const { root, fixture } = await open(
      withStatutory(),
      PREPARER,
      {},
      { adjust, runStatutory: stub(() => of(remittance('run1'))) },
    );

    root.querySelector<HTMLButtonElement>('tbody button[aria-expanded]')!.click();
    await settle(fixture);
    const detail = root.querySelector('.detail-row')!;
    expect(texts(detail, '.detail__source > .text-muted')).toEqual([
      'Adjusted',
      'Limited to the pay',
    ]);
    expect(text(detail, 'section[aria-label^="Deductions"] li')).toContain(
      'Reason: Agency statement',
    );
    expect(texts(detail, '.detail__note')).toEqual([
      'Deductions were limited to the pay.',
      'Employer adds ₱222.23 (not taken from pay).',
    ]);
    // Adjust is offered on calculated amounts only, never on one typed by hand.
    expect(texts(detail, '.detail__source button')).toEqual([
      'Adjust SSS contribution',
      'Adjust Withholding tax',
    ]);

    detail.querySelector<HTMLButtonElement>('.detail__source button')!.click();
    await settle(fixture);
    const dialog = root.querySelector('app-adjust-statutory-dialog')!;
    expect(text(dialog, '.dialog__body p')).toContain('The table gave ₱150.00 for Juan Dela Cruz.');
    type(dialog, 'app-money-input input', '140.50');
    type(dialog, 'textarea', ' Agency statement ');
    buttonNamed(dialog, 'Save amount').click();
    await settle(fixture);

    expect(adjust).toHaveBeenCalledWith('run1', 'w1', 'Sss', 14050, 'Agency statement', 2);
    expect(root.querySelector('app-adjust-statutory-dialog')).toBeNull();
  });

  it('shows what each agency is owed and recalculates a draft after saying adjustments are reset', async () => {
    const recalculate = stub(() => of(withStatutory({ version: 3 })));
    const { root, fixture } = await open(
      withStatutory(),
      PREPARER,
      {},
      { recalculate, runStatutory: stub(() => of(remittance('run1'))) },
    );

    const remit = root.querySelector('details.fold')!;
    expect(text(remit, 'summary')).toBe('Contributions and tax to remit ₱414.67');
    expect(texts(remit, 'dt .agency')).toEqual(['SSS', 'Withholding tax']);
    expect(texts(remit, 'dt .text-small')).toEqual([
      '₱166.67 from the pay of 1 worker, ₱222.23 from the company',
      '₱25.77 from the pay of 1 worker',
    ]);
    expect(texts(remit, 'dd')).toEqual(['₱388.90', '₱25.77', '₱414.67']);

    buttonNamed(await openMore(fixture), 'Recalculate payroll').click();
    await settle(fixture);
    const dialog = root.querySelector('app-recalculate-statutory-dialog')!;
    expect(text(dialog, 'strong')).toBe('1 adjusted amount goes');
    buttonNamed(dialog, 'Recalculate').click();
    await settle(fixture);

    expect(recalculate).toHaveBeenCalledWith('run1', 2);
  });

  it('asks nobody to remit for a payroll that was voided', async () => {
    const { root } = await open(
      withStatutory({ status: 'Voided', voidReason: 'Prepared by mistake' }),
      PREPARER,
      {},
      { runStatutory: stub(() => of(remittance('run1'))) },
    );

    const amounts = root.querySelector('details.fold')!;
    expect(text(amounts, 'summary')).toBe('Contributions and tax worked out ₱414.67');
    expect(amounts.textContent).not.toContain('remit');
  });

  it('gives a reader the summary but no way to adjust or recalculate', async () => {
    const { root, fixture } = await open(
      withStatutory(),
      READER,
      {},
      { runStatutory: stub(() => of(remittance('run1'))) },
    );
    root.querySelector<HTMLButtonElement>('tbody button[aria-expanded]')!.click();
    await settle(fixture);

    expect(texts(root, 'details.fold dd')).toEqual(['₱388.90', '₱25.77', '₱414.67']);
    expect(texts(root, '.detail__source > .text-muted')).toEqual([
      'Adjusted',
      'Limited to the pay',
    ]);
    expect(root.querySelector('.detail__source button')).toBeNull();
    expect(await stepsOf(fixture)).toEqual([]);
  });
});

describe('PayrollRunPage premiums and 13th-month pay', () => {
  it('folds a worker’s premiums and night pay under the gross, leaving out what is zero', async () => {
    const premium = run({
      lines: [
        line({
          regularPayMinor: 160_000,
          premiumPayMinor: 104_000,
          overtimePayMinor: 33_800,
          nightPayMinor: 2_600,
          nightHours: 2,
          grossPayMinor: 300_400,
          netPayMinor: 300_400,
        }),
      ],
    });
    const { root, fixture } = await open(premium, READER);

    expect(root.querySelector('.rows__note')).toBeNull();
    root.querySelector<HTMLButtonElement>('tbody button[aria-expanded]')!.click();
    await settle(fixture);
    expect(texts(root, '.detail__pairs dt')).toEqual([
      'Regular pay',
      'Overtime and premium',
      'Night differential 2 h at night',
    ]);
    expect(texts(root, '.detail__pairs dd')).toEqual(['₱1,600.00', '₱1,378.00', '₱26.00']);
  });

  it('says in one line that no holiday is entered for the year, only when the API says so', async () => {
    const { root } = await open(run({ holidaysMissingForYear: 2026 }), READER);

    expect(texts(root, '.rows__note')).toContain(
      'No holidays are entered for 2026. Add them under Payroll, Holidays if any fall in this period.',
    );
  });

  it('says in one line how many workers on archived projects were left out of holiday pay, only when there are any', async () => {
    const { root } = await open(run({ workersOnArchivedProjectsLeftOut: 2 }), READER);

    expect(texts(root, '.rows__note')).toContain(
      '2 workers posted to archived projects were left out of holiday pay.',
    );
  });

  it('offers a preparer one way to recalculate a draft, even without contribution tables', async () => {
    const { fixture } = await open(
      run(),
      PREPARER,
      {},
      {
        status: stub(() => of({ today: '2026-11-01', agencies: [] })),
      },
    );

    expect(
      (await stepsOf(fixture)).filter((label) => label === 'Recalculate payroll'),
    ).toHaveLength(1);
  });

  it('shows a 13th-month payroll by its year with each worker’s basic pay, and asks for no contributions', async () => {
    const thirteenth = run({
      kind: 'ThirteenthMonth',
      year: 2026,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
      workerCount: 1,
      lines: [
        line({
          regularHours: 0,
          overtimeHours: 0,
          regularPayMinor: 0,
          overtimePayMinor: 0,
          thirteenthMonthPayMinor: 20_000,
          thirteenthMonthBasisMinor: 240_000,
          grossPayMinor: 20_000,
          netPayMinor: 20_000,
        }),
      ],
    });
    const status = stub(() => of(allSetUp()));
    const runStatutory = stub(() => of(noRemittance('run1')));
    const { root } = await open(thirteenth, PREPARER, {}, { status, runStatutory });

    expect(TestBed.inject(PageTitleState).title()).toBe('13th-month pay 2026');
    expect(texts(root, 'tbody tr:first-child td')[0]).toBe('Basic pay ₱2,400.00');
    expect(text(root, 'thead th:nth-child(2)')).toBe('Worked out from');
    // It comes from the year's payrolls, not from hours, and carries no contributions.
    expect(texts(root, 'app-steps li')).toEqual([
      'Prepared by Hannah HR-Officer, done',
      'An accountant approves it',
      'Pay the workers',
    ]);
    expect(status).not.toHaveBeenCalled();
    expect(runStatutory).not.toHaveBeenCalled();
    expect(root.querySelector('app-alert, .rows__note')).toBeNull();
  });
});
