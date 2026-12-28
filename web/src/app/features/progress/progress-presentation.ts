import { formatMoney, formatMoneyShort } from '../../shared/presentation/money';
import { formatBpsWhole } from '../../shared/presentation/percent';
import {
  CostRuler,
  costRuler,
  likelyFinish,
  likelyMargin,
} from '../outlook/outlook-presentation';
import { contractPriceOf } from '../projects/contract-price';
import { EarnedValue, PlannedFrom, VarianceBasis } from './progress.models';

// Plain-words sentences for the figures the server worked out. Nothing here calculates earned value: it only turns the numbers
// the API sent into the words a project manager would use.

export type Tone = 'good' | 'warning' | 'neutral';

export interface Sentence {
  readonly text: string;
  readonly tone: Tone;
}

/** A share in basis points as a whole percent: 4706 gives "47%". Nothing (not enough to say) gives an empty string. */
export function wholePercent(bps: number | null): string {
  return bps === null ? '' : formatBpsWhole(bps);
}

/** One figure of where the project stands, with what it was when unsaved changes move it. */
export interface StandingRow {
  readonly name: string;
  readonly text: string;
  readonly was: string;
}

/** "₱3,360,000.00 over", "₱20,000.00 under" or "On budget". */
function againstBudget(value: EarnedValue, currency: string): string {
  const under = value.forecastVarianceMinor;
  if (under === 0) return 'On budget';
  return `${formatMoney(Math.abs(under), currency)} ${under < 0 ? 'over' : 'under'}`;
}

/** What the company keeps at the likely finish; nothing to say without a contract price. */
function keptOf(value: EarnedValue): number | null {
  return contractPriceOf(value.contractPriceMinor) === null ? null : value.forecastMarginMinor;
}

/** The four figures a person checks an update by. `saved` is given while unsaved changes are tried, so each shows what it was. */
export function standingRows(
  value: EarnedValue,
  saved: EarnedValue | null,
  currency: string,
): StandingRow[] {
  const rows: { readonly name: string; readonly read: (of: EarnedValue) => string }[] = [
    { name: 'Likely finish', read: (of) => formatMoney(of.forecastMinor, currency) },
    { name: 'Against the budget', read: (of) => againstBudget(of, currency) },
    { name: 'Work done', read: (of) => wholePercent(of.percentCompleteBps) },
    {
      name: 'Margin you keep',
      read: (of) => {
        const kept = keptOf(of);
        return kept === null ? '' : formatMoney(kept, currency);
      },
    },
  ];
  return rows
    .map(({ name, read }) => {
      const text = read(value);
      const was = saved ? read(saved) : '';
      return { name, text, was: was === text ? '' : was };
    })
    .filter((row) => row.text !== '');
}

/** What the unsaved changes do to the finish: "₱3.80M less than before". */
export function finishChange(value: EarnedValue, saved: EarnedValue, currency: string): string {
  const moved = value.forecastMinor - saved.forecastMinor;
  if (moved === 0) return 'The likely finish stays the same.';
  return `${formatMoneyShort(Math.abs(moved), currency)} ${moved < 0 ? 'less' : 'more'} than before these changes.`;
}

/** Spent, budget, likely finish and contract price as one small bar. */
export function standingRuler(
  value: EarnedValue,
  basis: VarianceBasis,
  currency: string,
): CostRuler | null {
  return costRuler(
    {
      basis,
      budgetMinor: value.budgetMinor,
      spentMinor: value.spentMinor,
      orderedMinor: 0,
      finish: likelyFinish({
        estimateAtCompletionMinor: value.forecastMinor,
        overBudgetMinor: -value.forecastVarianceMinor,
      }),
      contractPriceMinor: contractPriceOf(value.contractPriceMinor),
      margin: likelyMargin(keptOf(value)),
    },
    currency,
  );
}

/** "Spent ₱7,210,000.00 for work worth ₱6,070,800.00". */
export function spentForWorth(value: EarnedValue, currency: string): Sentence {
  const text = `Spent ${formatMoney(value.spentMinor, currency)} for work worth ${formatMoney(value.earnedMinor, currency)}`;
  return { text, tone: value.earnedMinor >= value.spentMinor ? 'good' : 'warning' };
}

/** What each peso spent is earning, said the way a person counts: "Each peso spent is earning 84 centavos of work." */
export function costIndexSentence(
  cpiBps: number | null,
  spentMinor: number,
  currency = 'PHP',
): Sentence | null {
  if (cpiBps === null) return null;
  if (cpiBps === 0 && spentMinor > 0)
    return { text: 'Money has been spent, but no work is recorded against it yet.', tone: 'warning' };
  const centavos = Math.round(cpiBps / 100);
  if (centavos >= 100) {
    return { text: `Each peso spent is earning ${formatMoney(centavos, currency)} of work.`, tone: 'good' };
  }
  return {
    text: `Each peso spent is earning ${centavos} centavo${centavos === 1 ? '' : 's'} of work.`,
    tone: 'warning',
  };
}

/**
 * Where the work stands against the plan for today. Nothing when there is no plan to measure against. When the planned value
 * follows the project's schedule, the sentence says so, so nobody mistakes it for the straight line between the project's dates.
 */
export function scheduleSentence(spiBps: number | null, plannedFrom: PlannedFrom | null = null): Sentence | null {
  if (spiBps === null) return null;
  const share = wholePercent(spiBps);
  const bySchedule = plannedFrom === 'Schedule';
  const plan = bySchedule ? 'the schedule planned' : 'was planned';
  if (spiBps === 10_000)
    return {
      text: bySchedule
        ? 'On schedule: the work done matches what the schedule planned for today.'
        : 'On schedule: the work done matches the plan for today.',
      tone: 'good',
    };
  return spiBps > 10_000
    ? { text: `Ahead of schedule: the work done is ${share} of what ${plan} by today.`, tone: 'good' }
    : { text: `Behind schedule: the work done is ${share} of what ${plan} by today.`, tone: 'warning' };
}
