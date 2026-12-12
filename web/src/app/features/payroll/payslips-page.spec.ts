import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { signInForTest } from '../../testing/session-fixture';
import { PayrollApi } from './payroll-api';
import { PayrollRun } from './payroll.models';
import { line, manual, run } from './payroll.fixtures';
import { PayslipsPage } from './payslips-page';

async function open(payroll: PayrollRun, url = '/payroll/run1/payslips') {
  const get = vi.fn(() => of(payroll));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'payroll/:id/payslips', component: PayslipsPage }],
        withComponentInputBinding(),
      ),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PayrollApi, useValue: { get } },
    ],
  });
  await signInForTest(TestBed.inject(SessionState), TestBed.inject(HttpTestingController), {
    roles: ['Custom'],
    permissions: [Permission.payrollRead],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, PayslipsPage);
  await settle(harness.fixture);
  return { harness, root: harness.fixture.nativeElement as HTMLElement };
}

const approved = (overrides: Partial<PayrollRun> = {}): PayrollRun =>
  run({
    status: 'Approved',
    lines: [
      line({ holidayPayMinor: 80_000, holidayDates: ['2026-10-26'], grossPayMinor: 942_500 }),
      line({
        workerId: 'w2',
        workerName: 'Pedro Reyes',
        employeeNumber: 'W-002',
        designation: 'Mason',
        regularHours: 40,
        overtimeHours: 0,
        regularPayMinor: 400_000,
        overtimePayMinor: 0,
        grossPayMinor: 400_000,
        deductionsMinor: 15_000,
        netPayMinor: 385_000,
        deductions: [manual('d1', 'SSS contribution', 15_000)],
        employerSharesMinor: 31_000,
      }),
    ],
    ...overrides,
  });

describe('PayslipsPage', () => {
  it('shows one worker at a time with what they earned, what was taken and what they take home', async () => {
    const { root } = await open(approved());

    expect(root.textContent).toContain('Acme Builders');
    expect(texts(root, '.payslip__rows li')[0]).toContain('80 regular hours');
    expect(root.querySelectorAll('.payslip')).toHaveLength(1);
    expect(root.querySelector('.payslip')?.textContent).toContain('Juan Dela Cruz');
    expect(root.querySelector('.payslip')?.textContent).toContain('Not worked: 26 Oct 2026');
    expect(text(root, '.payslip__net')).toContain('Net pay');
    // No deductions on this slip, so no empty heading for them.
    expect(root.querySelector('.payslip')?.textContent).not.toContain('Deductions');
  });

  it('opens on the worker named in the address, with each deduction and no employer share or rate', async () => {
    const { root } = await open(approved(), '/payroll/run1/payslips?worker=w2');

    const slip = root.querySelector('.payslip')!;
    expect(slip.textContent).toContain('Pedro Reyes');
    expect(slip.textContent).toContain('SSS contribution');
    expect(slip.textContent).toContain('Total deductions');
    expect(slip.textContent).not.toContain('310.00');
    expect(slip.textContent?.toLowerCase()).not.toContain('employer');
    expect(slip.textContent?.toLowerCase()).not.toContain('rate');
  });

  it('puts every payslip on the page only while printing all of them', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      expect(document.querySelectorAll('.payslip')).toHaveLength(2);
    });
    const { harness, root } = await open(approved());

    buttonNamed(root, 'Print all payslips').click();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await settle(harness.fixture);

    expect(print).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll('.payslip')).toHaveLength(1);
    print.mockRestore();
  });

  it('says a draft has no payslips yet and offers the way back', async () => {
    const { root } = await open(run({ status: 'Draft' }));

    expect(text(root, '.alert')).toContain('Payslips are ready once this payroll is approved.');
    expect(root.querySelector('.payslip')).toBeNull();
    expect(root.querySelector('a[href="/payroll/run1"]')).not.toBeNull();
  });

  it('says a voided payroll has no payslips that apply', async () => {
    const { root } = await open(run({ status: 'Voided' }));

    expect(text(root, '.alert')).toContain(
      'This payroll was voided, so its payslips no longer apply.',
    );
  });

  it('names a 13th-month payslip by its year', async () => {
    const { root } = await open(
      approved({
        kind: 'ThirteenthMonth',
        year: 2026,
        lines: [
          line({
            regularPayMinor: 0,
            overtimePayMinor: 0,
            grossPayMinor: 20_000,
            netPayMinor: 20_000,
            thirteenthMonthPayMinor: 20_000,
            thirteenthMonthBasisMinor: 240_000,
          }),
        ],
      }),
    );

    expect(root.textContent).toContain('13th-month pay 2026');
    expect(root.querySelectorAll('.payslip__rows li')).toHaveLength(1);
    expect(root.textContent).not.toContain('Print all payslips');
  });
});
