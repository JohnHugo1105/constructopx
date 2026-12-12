import { formatMoney } from '../../shared/presentation/money';
import { PayrollLine, PayrollRun } from './payroll.models';
import { BreakdownRow, payBreakdown, runLabel } from './premium-rules';

/** One worker's payslip, every figure from the API and already in words. Employer shares and the daily rate are never part of it. */
export interface Payslip {
  readonly workerId: string;
  readonly workerName: string;
  readonly employeeNumber: string;
  readonly designation: string;
  readonly earnings: readonly BreakdownRow[];
  readonly gross: string;
  readonly deductions: readonly { readonly description: string; readonly amount: string }[];
  readonly totalDeductions: string;
  readonly net: string;
}

const hours = (value: number): string => `${Number(value.toFixed(2))}`;

/** What a payslip page says in place of a slip while the payroll is not approved, or null when payslips can be shown. */
export function payslipsUnavailable(run: PayrollRun): string | null {
  if (run.status === 'Draft') return 'Payslips are ready once this payroll is approved.';
  if (run.status === 'Voided') return 'This payroll was voided, so its payslips no longer apply.';
  return null;
}

/** The heading over the slips: the pay period, or "13th-month pay 2026". */
export function payslipPeriod(run: PayrollRun): string {
  return runLabel(run);
}

/** The earnings rows of one slip: only what was earned, with the hours behind it and the holiday dates. */
function earningsOf(line: PayrollLine, money: (minor: number) => string): readonly BreakdownRow[] {
  return payBreakdown(line, money)
    .filter((row) => row.label !== 'Regular pay' || line.regularPayMinor > 0)
    .map((row) => {
      if (row.label === 'Regular pay')
        return { ...row, note: `${hours(line.regularHours)} regular hours` };
      if (row.label === 'Overtime and premium' && line.overtimeHours > 0)
        return { ...row, note: `${hours(line.overtimeHours)} overtime hours` };
      return row;
    });
}

/** One slip for each worker on an approved payroll, in the payroll's own order. */
export function payslipsOf(run: PayrollRun, currencyCode: string): readonly Payslip[] {
  const money = (minor: number): string => formatMoney(minor, currencyCode);
  return run.lines.map((line) => ({
    workerId: line.workerId,
    workerName: line.workerName,
    employeeNumber: line.employeeNumber,
    designation: line.designation,
    earnings: earningsOf(line, money),
    gross: money(line.grossPayMinor),
    deductions: line.deductions.map((item) => ({
      description: item.description,
      amount: money(item.amountMinor),
    })),
    totalDeductions: money(line.deductionsMinor),
    net: money(line.netPayMinor),
  }));
}
