import { formatQuantity } from '../../shared/presentation/quantity';
import { formatDate } from '../../shared/presentation/business-time';
import {
  DeliveryLook,
  daysLate,
  expectedWords,
  presentDelivery,
} from '../../shared/presentation/delivery';
import { formatMoney } from '../../shared/presentation/money';
import { IconName } from '../../shared/ui/icon/icon';
import { ChipTone } from '../../shared/ui/status-chip/status-chip';
import {
  DeliveryState,
  OpenPurchaseOrderLine,
  PurchaseOrderLine,
  PurchaseOrderStatus,
} from './purchasing.models';

export interface StatusPresentation {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
  /** One short sentence for the order page: what the state means for the money. */
  readonly meaning: string;
}

/** How each order state looks and reads, in one place: the list, the order page and the project tab always agree. */
export const ORDER_STATUS: Record<PurchaseOrderStatus, StatusPresentation> = {
  Draft: {
    label: 'Draft',
    tone: 'neutral',
    icon: 'pencil',
    meaning: 'Not approved yet, so it does not count in the project.',
  },
  Approved: {
    label: 'Approved',
    tone: 'info',
    icon: 'check-circle',
    meaning: 'What the supplier has not billed yet counts as ordered.',
  },
  Closed: {
    label: 'Closed',
    tone: 'neutral',
    icon: 'lock',
    meaning: 'Closed early. What was not billed no longer counts.',
  },
  Cancelled: {
    label: 'Cancelled',
    tone: 'warning',
    icon: 'minus-circle',
    meaning: 'Called off. It does not count in the project.',
  },
};

/** The word for a status this client does not know, so a new one never breaks a page. */
export function presentStatus(status: string): StatusPresentation {
  return Object.hasOwn(ORDER_STATUS, status)
    ? ORDER_STATUS[status as PurchaseOrderStatus]
    : { label: status, tone: 'neutral', icon: 'info', meaning: '' };
}

/** The status chips above the orders list. "All" leaves the status out of the question. */
export const STATUS_FILTERS = ['All', 'Draft', 'Approved', 'Closed', 'Cancelled'] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

/** "PO-0003 line 2, Rebar 16 mm, ₱3,000.00 remaining": one line of the "Against a purchase order" choice. */
export function openLineLabel(line: OpenPurchaseOrderLine, currencyCode: string): string {
  const remaining =
    line.remainingGrossMinor > 0
      ? `${formatMoney(line.remainingGrossMinor, currencyCode)} remaining`
      : 'fully billed';
  return `${line.orderNumber} line ${line.lineNumber}, ${line.description}, ${remaining}`;
}

/**
 * What a line's bills come to against what was ordered, in plain words. On a closed order nothing more is billed, so what was not
 * is no longer "not billed yet".
 */
export function invoicedSummary(
  line: { invoicedGrossMinor: number; remainingGrossMinor: number; overByGrossMinor: number },
  currencyCode: string,
  closed = false,
): string {
  if (line.overByGrossMinor > 0)
    return `Over by ${formatMoney(line.overByGrossMinor, currencyCode)}`;
  if (closed) {
    return line.remainingGrossMinor > 0
      ? `${formatMoney(line.remainingGrossMinor, currencyCode)} not billed`
      : 'Fully billed';
  }
  if (line.invoicedGrossMinor === 0) return 'Not billed yet';
  return line.remainingGrossMinor === 0
    ? 'Fully billed'
    : `${formatMoney(line.remainingGrossMinor, currencyCode)} not billed yet`;
}

// ---- Deliveries ------------------------------------------------------------------------------------------------------------

/**
 * The delivery chip an orders list shows, or null when none applies. Only an approved order has one, and only once something has
 * arrived or the order says when it is expected: a draft, a closed order or an order nobody is waiting on shows nothing. One that
 * should have been here by `today` says so first.
 */
export function listDeliveryChip(
  order: {
    status: PurchaseOrderStatus;
    deliveryState: DeliveryState | null;
    expectedDate: string | null;
  },
  today: string,
): DeliveryLook | null {
  if (order.status !== 'Approved' || order.deliveryState === null) return null;
  const late = daysLate(order, today);
  if (order.deliveryState !== 'NotReceived') return presentDelivery(order.deliveryState, late);
  if (order.expectedDate === null) return null;
  return late > 0
    ? { label: `Late, expected ${formatDate(order.expectedDate)}`, tone: 'danger', icon: 'clock' }
    : { label: expectedWords(order.expectedDate), tone: 'neutral', icon: 'clock' };
}

// One quantity format for the whole client (shared/presentation/quantity.ts); re-exported here so the purchasing screens keep one import.
export { formatQuantity };

/** "4 of 10 pc delivered, ₱2,000.00 billed": how far one line is. */
export function lineFlow(
  line: Pick<PurchaseOrderLine, 'quantity' | 'unit' | 'receivedQuantity' | 'invoicedGrossMinor'>,
  currencyCode: string,
): string {
  return `${formatQuantity(line.receivedQuantity)} of ${formatQuantity(line.quantity)} ${line.unit} delivered, ${formatMoney(line.invoicedGrossMinor, currencyCode)} billed`;
}

/** The advisory on a line invoiced for more than what has arrived is worth, or null when it does not apply. */
export function aheadOfDeliveryNote(
  line: Pick<
    PurchaseOrderLine,
    'invoicedAheadOfDelivery' | 'invoicedGrossMinor' | 'receivedValueGrossMinor'
  >,
  currencyCode: string,
): string | null {
  if (!line.invoicedAheadOfDelivery) return null;
  return `Billed ahead of delivery: ${formatMoney(line.invoicedGrossMinor, currencyCode)} billed for ${formatMoney(line.receivedValueGrossMinor, currencyCode)} delivered so far. The bill stands.`;
}

/** The firm's kind in words: "Supplier", "Subcontractor" or "Supplier and subcontractor". */
export function kindLabel(firm: { isSupplier: boolean; isSubcontractor: boolean }): string {
  if (firm.isSupplier && firm.isSubcontractor) return 'Supplier and subcontractor';
  return firm.isSubcontractor ? 'Subcontractor' : 'Supplier';
}
