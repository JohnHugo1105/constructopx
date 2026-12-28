import { formatMoney } from '../../shared/presentation/money';
import { ChipTone } from '../../shared/ui/status-chip/status-chip';
import { IconName } from '../../shared/ui/icon/icon';
import {
  BudgetBaseline,
  ChangeOrderLineKind,
  ChangeOrderReason,
  ChangeOrderStatus,
  GovernmentLimit,
} from './change-orders.models';

export const REASON_LABELS: Record<ChangeOrderReason, string> = {
  ClientRequest: 'Client request',
  DesignChange: 'Design change',
  SiteCondition: 'Site condition',
  ErrorOrOmission: 'Error or omission',
  Other: 'Other',
};

export const REASON_CHOICES = (Object.keys(REASON_LABELS) as ChangeOrderReason[]).map((value) => ({
  value,
  label: REASON_LABELS[value],
}));

export const LINE_KIND_LABELS: Record<ChangeOrderLineKind, string> = {
  Add: 'Add',
  Revise: 'Revise',
  Omit: 'Omit',
};

export interface StatusLook {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
}

/** How a change order's state reads. A voided draft or submitted order was discarded; only an approved one was reversed. */
export function statusLook(
  status: ChangeOrderStatus,
  voidedFrom: ChangeOrderStatus | null = null,
): StatusLook {
  switch (status) {
    case 'Draft':
      return { label: 'Draft', tone: 'neutral', icon: 'pencil' };
    case 'Submitted':
      return { label: 'Waiting for approval', tone: 'info', icon: 'clock' };
    case 'Approved':
      return { label: 'Approved', tone: 'success', icon: 'check-circle' };
    case 'Rejected':
      return { label: 'Rejected', tone: 'danger', icon: 'error' };
    case 'Voided':
      return voidedFrom === 'Approved'
        ? { label: 'Voided', tone: 'warning', icon: 'restore' }
        : { label: 'Discarded', tone: 'neutral', icon: 'archive' };
  }
}

/**
 * The one line a government project shows when added work passes the agency's limit, or null. The server decides whether it
 * passes; approval is still allowed (the agency's approval is a person's act outside the system).
 */
export function governmentLimitNotice(limit: GovernmentLimit | null | undefined): string | null {
  return limit?.applies && limit.exceeds
    ? 'Added work on this government project passes 10% of the original contract price. Check that the agency has approved it.'
    : null;
}

/** A signed change of money: "+₱1,000.00", "-₱560.00", or "No change". */
export function signedMoney(minor: number, currencyCode: string): string {
  if (minor === 0) return 'No change';
  return `${minor > 0 ? '+' : ''}${formatMoney(minor, currencyCode)}`;
}

/** The parts of an order's effect, each kept whole on screen: ["Budget +₱999.99", "Price +₱1,500.00"]. */
export function effectParts(
  budgetGrossMinor: number,
  priceDeltaMinor: number,
  currencyCode: string,
): string[] {
  const parts: string[] = [];
  if (budgetGrossMinor !== 0) parts.push(`Budget ${signedMoney(budgetGrossMinor, currencyCode)}`);
  if (priceDeltaMinor !== 0) parts.push(`Price ${signedMoney(priceDeltaMinor, currencyCode)}`);
  return parts.length === 0 ? ['No change to the budget or the price'] : parts;
}

/** "goes up by ₱999.99", "goes down by ₱560.00" or "stays as it is". */
export function goesBy(minor: number, currencyCode: string): string {
  if (minor === 0) return 'stays as it is';
  return `goes ${minor > 0 ? 'up' : 'down'} by ${formatMoney(Math.abs(minor), currencyCode)}`;
}

/** What approving does, in words: "The budget goes up by ₱999.99 and the contract price goes up by ₱1,500.00". */
export function effectSummary(
  budgetGrossMinor: number,
  priceDeltaMinor: number,
  currencyCode: string,
): string {
  const price = `the contract price ${goesBy(priceDeltaMinor, currencyCode)}`;
  return `The budget ${goesBy(budgetGrossMinor, currencyCode)} and ${price}`;
}

/** The state a change order is in, with the one it was in before it was voided. */
interface OrderState {
  readonly status: ChangeOrderStatus;
  readonly voidedFromStatus: ChangeOrderStatus | null;
}

/** How to speak of what a change does: only an approved one does it. */
interface EffectWords {
  readonly added: string;
  readonly taken: string;
  readonly lost: string;
  readonly goes: string;
  readonly stays: string;
}

const UNDECIDED: EffectWords = {
  added: 'Would be added to',
  taken: 'Would be taken off',
  lost: 'Would come out of',
  goes: 'would go',
  stays: 'would stay as it is',
};
const IN_FORCE: EffectWords = {
  added: 'Added to',
  taken: 'Taken off',
  lost: 'Comes out of',
  goes: 'goes',
  stays: 'stays as it is',
};
const REVERSED: EffectWords = {
  added: 'Was added to',
  taken: 'Was taken off',
  lost: 'Came out of',
  goes: 'went',
  stays: 'stayed as it was',
};
const NEVER_COUNTED: EffectWords = {
  added: 'Would have been added to',
  taken: 'Would have been taken off',
  lost: 'Would have come out of',
  goes: 'would have gone',
  stays: 'would have stayed as it was',
};

function effectWords({ status, voidedFromStatus }: OrderState): EffectWords {
  switch (status) {
    case 'Draft':
    case 'Submitted':
      return UNDECIDED;
    case 'Approved':
      return IN_FORCE;
    case 'Rejected':
      return NEVER_COUNTED;
    case 'Voided':
      return voidedFromStatus === 'Approved' ? REVERSED : NEVER_COUNTED;
  }
}

/** What the change does to the budget before VAT, in the tense of its state: "would go up by ₱300,000.00". */
export function budgetGoesBy(
  order: OrderState & { readonly budgetEffectNetMinor: number },
  currencyCode: string,
): string {
  const words = effectWords(order);
  const minor = order.budgetEffectNetMinor;
  if (minor === 0) return words.stays;
  return `${words.goes} ${minor > 0 ? 'up' : 'down'} by ${formatMoney(Math.abs(minor), currencyCode)}`;
}

export interface EffectRow {
  readonly label: string;
  readonly amount: string;
  /** The line the others add up to. */
  readonly result: boolean;
}

/**
 * What a change does, in the order it matters: to the budget, to the contract price, and to the margin the company keeps. The label says the
 * direction and whether it counts yet, so an amount never needs a sign. Without a contract price there is no margin to speak of.
 */
export function effectRows(
  order: OrderState & {
    readonly budgetEffectGrossMinor: number;
    readonly contractPriceDeltaMinor: number;
    readonly marginEffectMinor?: number;
  },
  hasContractPrice: boolean,
  currencyCode: string,
): readonly EffectRow[] {
  const words = effectWords(order);
  const row = (minor: number, of: string, less = words.taken, result = false): EffectRow => ({
    label:
      minor === 0
        ? `${of[0]!.toUpperCase()}${of.slice(1)}`
        : `${minor > 0 ? words.added : less} ${of}`,
    amount: minor === 0 ? 'No change' : formatMoney(Math.abs(minor), currencyCode),
    result,
  });
  const rows = [
    row(order.budgetEffectGrossMinor, 'the budget'),
    row(order.contractPriceDeltaMinor, 'the contract price'),
  ];
  if (
    order.marginEffectMinor !== undefined &&
    (hasContractPrice || order.contractPriceDeltaMinor !== 0)
  )
    rows.push(row(order.marginEffectMinor, 'your margin', words.lost, true));
  return rows;
}

export interface BaselineRow {
  readonly label: string;
  readonly original: string;
  readonly changes: string;
  readonly revised: string;
}

export interface BaselineView {
  readonly rows: readonly BaselineRow[];
  /** One line of plain words under the figures. */
  readonly sentence: string;
  /** Submitted orders waiting for a decision and what they would change, or null when there are none. */
  readonly pending: { readonly count: string; readonly effect: readonly string[] } | null;
  readonly reconciles: boolean;
}

/** The baseline card's figures, all with VAT, written the way they are shown. Only a locked budget has one. */
export function baselineView(baseline: BudgetBaseline, currencyCode: string): BaselineView {
  const money = (minor: number | null) =>
    minor === null ? 'None' : formatMoney(minor, currencyCode);
  const rows: BaselineRow[] = [
    {
      label: 'Budget',
      original: money(baseline.originalBudgetGrossMinor),
      changes: signedMoney(baseline.approvedBudgetGrossMinor, currencyCode),
      revised: money(baseline.revisedBudgetGrossMinor),
    },
  ];
  if (baseline.originalContractPriceMinor !== null || baseline.revisedContractPriceMinor !== null)
    rows.push({
      label: 'Contract price',
      original: money(baseline.originalContractPriceMinor),
      changes: signedMoney(baseline.approvedContractPriceDeltaMinor, currencyCode),
      revised: money(baseline.revisedContractPriceMinor),
    });

  const approved = baseline.approvedCount;
  const sentence =
    approved === 0
      ? 'No change order has been approved yet, so the budget is still the original.'
      : `${approved} approved change order${approved === 1 ? '' : 's'} explain${approved === 1 ? 's' : ''} the difference from the original.`;
  const pending =
    baseline.pendingCount === 0
      ? null
      : {
          count: `${baseline.pendingCount} change order${baseline.pendingCount === 1 ? '' : 's'} waiting for approval`,
          effect: effectParts(
            baseline.pendingBudgetGrossMinor,
            baseline.pendingContractPriceDeltaMinor,
            currencyCode,
          ),
        };
  return { rows, sentence, pending, reconciles: baseline.reconciles };
}

/** What the signed-in person may do with an order in its current state. */
export interface ChangeOrderActions {
  readonly edit: boolean;
  readonly submit: boolean;
  readonly approve: boolean;
  readonly reject: boolean;
  readonly void: boolean;
  readonly discard: boolean;
}

export function allowedActions(
  status: ChangeOrderStatus,
  can: { readonly manage: boolean; readonly approve: boolean },
  archived: boolean,
): ChangeOrderActions {
  const open = !archived;
  return {
    edit: open && can.manage && status === 'Draft',
    submit: open && can.manage && status === 'Draft',
    approve: open && can.approve && status === 'Submitted',
    reject: open && can.approve && status === 'Submitted',
    void: open && can.approve && status === 'Approved',
    discard: open && can.manage && (status === 'Draft' || status === 'Submitted'),
  };
}
