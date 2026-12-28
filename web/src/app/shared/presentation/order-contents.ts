/** What an order is for: "Floor tiles 60x60", or "Floor tiles 60x60 and 2 more". Its number while it has no line to name. */
export function orderContents(order: {
  readonly number: string;
  readonly firstLine?: string | null;
  readonly lineCount?: number;
}): string {
  if (!order.firstLine) return order.number;
  const more = (order.lineCount ?? 1) - 1;
  return more > 0 ? `${order.firstLine} and ${more} more` : order.firstLine;
}
