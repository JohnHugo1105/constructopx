// Quantities are decimals, never money. Every screen writes one the same way: thousands grouped, up to four decimals, no trailing
// zeros ("2,000", "2.5", "1,234.5678"). A fixed locale, so a quantity reads the same on every phone.
const quantityFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

/** 14 gives "14", 2.5 gives "2.5", 30000 gives "30,000". */
export function formatQuantity(quantity: number): string {
  return quantityFormat.format(quantity);
}
