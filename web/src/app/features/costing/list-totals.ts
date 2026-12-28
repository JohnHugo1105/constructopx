import { formatMoney } from '../../shared/presentation/money';
import { TotaledPage } from './costing.models';

/** A list this long gets its search and filters; a shorter one is quicker to read than to search. */
export const SEARCH_FROM = 6;

/** What the rows are called: "cost" and "costs". */
export interface RowNoun {
  readonly one: string;
  readonly many: string;
}

interface TotalsContext extends RowNoun {
  readonly filtered: boolean;
  /** Voided rows are listed too: they are counted by themselves, because the total leaves them out. */
  readonly withVoided: boolean;
}

/** The totals of everything that matches, in one line for the head of the list ("13 costs, ₱9,737,600.00 with VAT") and one for its foot. */
export function describeTotals(
  page: TotaledPage<unknown> | undefined,
  currency: string,
  context: TotalsContext,
): { readonly sentence: string; readonly detail: string } | null {
  if (!page || (page.total === 0 && !context.filtered)) return null;
  const { netMinor, vatMinor, grossMinor } = page.totals;
  const money = (minor: number) => formatMoney(minor, currency);
  const voided = context.withVoided ? page.voidedCount : 0;
  const counted = page.total - voided;
  const count = `${counted} ${counted === 1 ? context.one : context.many}`;
  const matches = context.filtered ? (counted === 1 ? ' matches' : ' match') : '';
  return {
    sentence: `${count}${matches}, ${money(grossMinor)} with VAT${voided > 0 ? `, and ${voided} voided` : ''}`,
    detail: `${money(netMinor)} before VAT and ${money(vatMinor)} VAT.${voided > 0 ? ' Voided ones are not counted.' : ''}`,
  };
}

/** The one control for rows that no longer count: "Show 3 voided costs", "Hide voided costs". Empty while nothing is voided. */
export function voidedSwitch(voidedCount: number, shown: boolean, noun: RowNoun): string {
  if (voidedCount === 0) return '';
  const what = `voided ${voidedCount === 1 ? noun.one : noun.many}`;
  return shown ? `Hide ${what}` : `Show ${voidedCount} ${what}`;
}
