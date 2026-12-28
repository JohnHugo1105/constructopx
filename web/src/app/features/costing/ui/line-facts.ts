import { formatDate } from '../../../shared/presentation/business-time';
import { formatMoney } from '../../../shared/presentation/money';
import {
  describeClassification,
  formatQuantity,
  itemTypeLabel,
  vatTreatmentShort,
} from '../costing-labels';
import { BudgetLine, CostEntry } from '../costing.models';
import { LineFact } from './line-panel';

/** What a budget line and a cost both record, amounts first. `more` is what only one of them has. */
export function lineFacts(
  line: BudgetLine | CostEntry,
  currency: string,
  more: readonly (readonly [string, string | null | undefined])[],
): LineFact[] {
  const money = (minor: number) => formatMoney(minor, currency);
  const optional = (facts: readonly (readonly [string, string | null | undefined])[]) =>
    facts.flatMap(([label, value]) => (value ? [{ label, value }] : []));
  return [
    { label: 'Quantity', value: `${formatQuantity(line.quantity)} ${line.unit}` },
    {
      label: 'Unit cost',
      value: `${money(line.unitCostMinor)}, ${vatTreatmentShort(line.vatTreatment)}`,
    },
    { label: 'Before VAT', value: money(line.netMinor) },
    { label: 'VAT', value: money(line.vatMinor) },
    { label: 'Total', value: money(line.grossMinor), total: true },
    { label: 'Date', value: formatDate(line.entryDate) },
    { label: 'Work', value: describeClassification(line) },
    { label: 'Type', value: itemTypeLabel(line.itemType) },
    ...optional([['Sub-project', line.subProjectName], ...more, ['Remarks', line.remarks]]),
  ];
}
