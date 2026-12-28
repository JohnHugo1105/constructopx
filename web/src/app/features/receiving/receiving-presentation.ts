import { formatQuantity } from '../../shared/presentation/quantity';
import { OrderStatus, ReceivingLine } from './receiving.models';

// One quantity format for the whole client (shared/presentation/quantity.ts); re-exported here so the receiving screens keep one import.
export { formatQuantity };

/** Where a project's order is going: "Riverside Residences" or "Riverside Residences, Tower A". */
export function placeOf(order: { projectName: string; subProjectName: string | null }): string {
  return order.subProjectName ? `${order.projectName}, ${order.subProjectName}` : order.projectName;
}

/** What an order is still waiting for: "12 pc of Rebar 16 mm still to come", "3 items still to come", or that it is all here. */
export function stillToCome(
  lines: readonly Pick<ReceivingLine, 'description' | 'unit' | 'remainingQuantity'>[],
): string {
  const waiting = lines.filter((line) => line.remainingQuantity > 0);
  const [only] = waiting;
  if (!only) return 'Everything has arrived';
  return waiting.length === 1
    ? `${formatQuantity(only.remainingQuantity)} ${only.unit} of ${only.description} still to come`
    : `${waiting.length} items still to come`;
}

/** Why a delivery can't be recorded on an order that is not open, in the person's words. */
export function notOpenMessage(status: OrderStatus): string | null {
  switch (status) {
    case 'Draft':
      return 'The office has not approved this order yet, so deliveries can’t be recorded against it.';
    case 'Closed':
      return 'This order is closed, so no more deliveries can be recorded against it.';
    case 'Cancelled':
      return 'This order was cancelled, so deliveries can’t be recorded against it.';
    default:
      return null;
  }
}
