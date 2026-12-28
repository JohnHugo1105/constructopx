import { formatMoney, formatMoneyShort } from '../../shared/presentation/money';
import { RulerPart } from '../../shared/ui/ruler/ruler';
import { ProjectBilling, Receivables } from './billing.models';

type Length = Omit<RulerPart, 'text'>;
type Owed = Pick<Receivables, 'outstandingMinor' | 'overdueMinor' | 'retentionHeldMinor'> & {
  readonly collectedMinor?: number;
};

/** What clients have paid, owe and keep back, laid end to end. A part with nothing in it is left out. */
export function receivablesRuler(owed: Owed, currency: string) {
  return rulerOf(owedLengths(owed, currency), currency);
}

/** The same for one project, on the length of its contract price, so what is not billed yet shows too. */
export function contractRuler(billing: ProjectBilling, currency: string) {
  const exact = (minor: number) => formatMoney(minor, currency);
  const tax = billing.taxWithheldMinor ?? 0;
  const lengths: Length[] = [
    ...owedLengths(billing, currency),
    {
      fill: 'soft',
      length: tax,
      name: 'Tax withheld',
      short: 'Tax',
      note: `The client kept back ${exact(tax)} of tax and gives a certificate for it.`,
    },
  ];
  const billed = lengths.reduce((sum, part) => sum + part.length, 0);
  const rest = billing.remainingToBillMinor ?? 0;
  lengths.push({
    fill: 'open',
    // A down payment is received before its work is billed, so the open end is what the bar leaves; the amount is the server's.
    length: Math.max(0, (billing.contractPriceMinor ?? 0) - billed),
    name: 'Not billed yet',
    short: 'Not billed',
    note: `${exact(rest)} of the contract price is not billed yet.`,
  });
  return rulerOf(lengths, currency, new Map([['Not billed yet', rest]]));
}

function owedLengths(owed: Owed, currency: string): Length[] {
  const exact = (minor: number) => formatMoney(minor, currency);
  const received = owed.collectedMinor ?? 0;
  const dueLater = owed.outstandingMinor - owed.overdueMinor;
  return [
    {
      fill: 'solid',
      length: received,
      name: 'Received',
      note: `${exact(received)} paid so far.`,
    },
    {
      fill: 'hatched',
      length: owed.overdueMinor,
      name: 'Late',
      note: `${exact(owed.overdueMinor)} is past its due date.`,
    },
    {
      fill: 'soft',
      length: dueLater,
      name: 'Due later',
      note: `${exact(dueLater)} is billed and not due yet.`,
    },
    {
      fill: 'faint',
      length: owed.retentionHeldMinor,
      name: 'Kept as retention',
      short: 'Retention',
      note: `${exact(owed.retentionHeldMinor)} is held until the work is accepted. Bill it when the project is completed.`,
    },
  ];
}

/** `amounts` is for a length whose figure is not the length itself. */
function rulerOf(
  lengths: readonly Length[],
  currency: string,
  amounts = new Map<string, number>(),
) {
  const amount = (part: Length) => amounts.get(part.name) ?? part.length;
  const shown = lengths
    .filter((part) => part.length > 0)
    .map((part) => ({ ...part, text: formatMoneyShort(amount(part), currency) }));
  return {
    parts: shown,
    max: shown.reduce((sum, part) => sum + part.length, 0),
    label: `${shown.map((part) => `${part.name} ${formatMoney(amount(part), currency)}`).join(', ')}.`,
  };
}

/** "₱3,618,535.71 still to collect, all of it late": the one sentence over the bar. */
export function owedSentence(
  owed: { readonly outstandingMinor: number; readonly overdueMinor: number },
  currency: string,
): string {
  const { outstandingMinor: owing, overdueMinor: late } = owed;
  if (owing === 0) return 'Every issued bill is paid';
  const part =
    late === 0
      ? ''
      : late === owing
        ? ', all of it late'
        : `, ${formatMoney(late, currency)} of it late`;
  return `${formatMoney(owing, currency)} still to collect${part}`;
}
