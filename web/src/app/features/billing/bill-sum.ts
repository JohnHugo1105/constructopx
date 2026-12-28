import { formatMoney } from '../../shared/presentation/money';
import { formatBps } from '../../shared/presentation/percent';
import type { SumStep } from '../../shared/ui/waterfall/waterfall';
import { Bill } from './billing.models';

/**
 * How a bill comes to what the client pays, and what is still owed on it, one line at a time. Every amount is the server's; a line that is
 * nothing (no tax withheld, no down payment) is left out.
 */
export function billSum(bill: Bill, currency: string): readonly SumStep[] {
  const money = (minor: number) => formatMoney(minor, currency);
  const less = (name: string, size: number, note?: string): SumStep => ({
    kind: 'less',
    name,
    size,
    text: `-${money(size)}`,
    note,
  });
  const steps: SumStep[] = [
    first(bill, money),
    less('Retention', bill.retentionMinor, `${formatBps(bill.retentionBps)}, held by the client`),
    less(
      'Tax withheld',
      bill.withholdingMinor,
      `${formatBps(bill.withholdingBps)} of the amount before VAT`,
    ),
    less(
      'VAT withheld',
      bill.vatWithholdingMinor,
      `${formatBps(bill.vatWithholdingBps)} of the amount before VAT`,
    ),
    less('Down payment recovered', bill.advanceRecoveryMinor),
    {
      kind: 'whole',
      name: 'The client pays',
      size: bill.netReceivableMinor,
      text: money(bill.netReceivableMinor),
      strong: true,
    },
  ];
  if (bill.status === 'Issued' && bill.paidMinor > 0) {
    steps.push(less('Paid so far', bill.paidMinor));
    steps.push({
      kind: 'owed',
      name: 'Still to collect',
      size: bill.outstandingMinor,
      text: money(bill.outstandingMinor),
      strong: true,
    });
  }
  return steps.filter((step) => step.size > 0);
}

function first(bill: Bill, money: (minor: number) => string): SumStep {
  const step = { kind: 'whole', size: bill.grossMinor, text: money(bill.grossMinor) } as const;
  if (bill.kind === 'RetentionRelease') return { ...step, name: 'Retention released' };
  if (bill.kind === 'Advance')
    return {
      ...step,
      name: 'Down payment',
      note: `${formatBps(bill.advanceBps)} of the contract price`,
    };
  return { ...step, name: 'Work in this bill' };
}

/** Where a progress bill's first amount comes from; the other kinds say it in their name. */
export function workWords(bill: Bill, currency: string): string {
  if (bill.kind !== 'Progress') return '';
  const money = (minor: number) => formatMoney(minor, currency);
  const before = bill.previousCumulativeWorkMinor;
  const billed =
    before === 0 ? ', all of it in this bill' : ` and ${money(before)} of it was billed before`;
  const vat =
    bill.vatMinor === 0
      ? 'no VAT'
      : `${money(bill.vatMinor)} of VAT (${formatBps(bill.vatRateBps)})`;
  return `${money(bill.cumulativeWorkMinor ?? 0)} of work is done to date${billed}. This bill includes ${vat}.`;
}
