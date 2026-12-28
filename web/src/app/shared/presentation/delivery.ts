import { IconName } from '../ui/icon/icon';
import { ChipTone } from '../ui/status-chip/status-chip';
import { daysBetween, formatDate } from './business-time';

// How an order's delivery stands, in one place: the orders list, an order's own page and the deliveries pages always agree. An order is
// late by the rule the Today list follows: the day it was expected has passed and not all of it is here. The day itself is not late.

export interface DeliveryLook {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
}

const STATES: Readonly<Record<string, DeliveryLook>> = {
  NotReceived: { label: 'Nothing delivered yet', tone: 'neutral', icon: 'clock' },
  PartlyReceived: { label: 'Partly delivered', tone: 'info', icon: 'clock' },
  FullyReceived: { label: 'Delivered in full', tone: 'success', icon: 'check-circle' },
};

/** The chip for a delivery state. One this client does not know is shown as it came, so a new state never breaks a page. */
export function presentDelivery(state: string, daysLate = 0): DeliveryLook {
  if (daysLate > 0)
    return {
      label: state === 'PartlyReceived' ? 'Late, partly delivered' : 'Late',
      tone: 'danger',
      icon: 'clock',
    };
  return Object.hasOwn(STATES, state)
    ? STATES[state]!
    : { label: state, tone: 'neutral', icon: 'info' };
}

/** How many days an open order is late, or 0 when it is not: nothing was promised, its day has not passed, or everything is here. */
export function daysLate(
  order: { readonly expectedDate: string | null; readonly deliveryState: string | null },
  today: string,
): number {
  if (order.expectedDate === null || order.deliveryState === 'FullyReceived') return 0;
  return Math.max(0, daysBetween(order.expectedDate, today));
}

/** "8 days late", "1 day late". */
export function lateWords(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'} late`;
}

/** "Expected 5 Mar 2026", "8 days late, expected 20 Dec 2026", or "No date given" when the office did not say. */
export function expectedWords(
  date: string | null,
  late = 0,
  format: (date: string) => string = formatDate,
): string {
  if (!date) return 'No date given';
  return late > 0 ? `${lateWords(late)}, expected ${format(date)}` : `Expected ${format(date)}`;
}
