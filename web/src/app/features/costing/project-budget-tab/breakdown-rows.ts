import { CostSummary } from '../costing.models';
import { BudgetSlice, countAttention, describeAttention, sliceHealth } from '../health';

/** The three ways the project's money is split. */
export type BreakdownView = 'division' | 'subProject' | 'itemType';

export interface BreakdownRow {
  readonly key: string;
  readonly name: string;
  /** A quiet line under the name: the division number, a work-breakdown code, or why the row needs explaining. */
  readonly note: string;
  readonly figures: BudgetSlice;
  /** The group of lines with no division yet: an allocation gap to fix, not an overrun, so it is never shown as over budget. */
  readonly unassigned: boolean;
  /** For a row that holds others: how many of them are over budget, unbudgeted or near the limit ("1 over budget"). */
  readonly attention: string;
  readonly children: readonly BreakdownRow[];
}

const UNCLASSIFIED_NOTE = 'Budget, costs and orders that have no division yet. Give them one to see where they belong.';
const NO_BUDGET_NOTE = 'No budget was set for this.';
/** What the API calls "Whole project" beside the sub-projects. Here the total under the rows has that name, so this row says what it holds. */
const OUTSIDE_SUB_PROJECTS = 'Not in a sub-project';

/** Plain words for a row that needs explaining: money spent or ordered where nothing was budgeted. */
function unbudgetedNote(figures: BudgetSlice): string {
  return sliceHealth(figures) === 'Unbudgeted' ? NO_BUDGET_NOTE : '';
}

/** The summary's rows for one view, in the order the API sent them (the biggest overrun first). */
export function breakdownRows(summary: CostSummary, view: BreakdownView): BreakdownRow[] {
  switch (view) {
    case 'division':
      return summary.byDivision.map((division) => {
        const children = division.wbs.map<BreakdownRow>((code) => ({
          key: `${division.division ?? 'none'}:${code.wbsCode ?? code.name}`,
          name: code.name,
          note: [code.wbsCode ? `Code ${code.wbsCode}` : '', unbudgetedNote(code)]
            .filter(Boolean)
            .join('. '),
          figures: code,
          unassigned: false,
          attention: '',
          children: [],
        }));
        return {
          key: String(division.division ?? 'none'),
          name: division.name,
          note:
            division.division === null
              ? UNCLASSIFIED_NOTE
              : [`Division ${division.division}`, unbudgetedNote(division)]
                  .filter(Boolean)
                  .join('. '),
          figures: division,
          unassigned: division.division === null,
          attention: describeAttention(
            countAttention(children.map((child) => ({ health: sliceHealth(child.figures) }))),
          ),
          children,
        };
      });
    case 'subProject':
      return summary.bySubProject.map((sub) => ({
        key: sub.subProjectId ?? 'whole',
        name: sub.subProjectId === null ? OUTSIDE_SUB_PROJECTS : sub.name,
        note: unbudgetedNote(sub),
        figures: sub,
        unassigned: false,
        attention: '',
        children: [],
      }));
    case 'itemType':
      return summary.byItemType.map((type) => ({
        key: type.itemType,
        name: type.label,
        note: unbudgetedNote(type),
        figures: type,
        unassigned: false,
        attention: '',
        children: [],
      }));
  }
}

export interface BreakdownChoice {
  readonly value: BreakdownView;
  readonly label: string;
}

/**
 * The views worth offering. By division always; by sub-project only when the project has a real sub-project with money in it
 * (otherwise the one row would just be the whole project again); by type when there is anything to split.
 */
export function availableViews(summary: CostSummary): BreakdownChoice[] {
  const views: BreakdownChoice[] = [{ value: 'division', label: 'Division' }];
  if (summary.bySubProject.some((row) => row.subProjectId !== null))
    views.push({ value: 'subProject', label: 'Sub-project' });
  if (summary.byItemType.length > 0) views.push({ value: 'itemType', label: 'Type' });
  return views;
}

/** Whether a division has something inside that needs a look: over budget, unbudgeted or near its limit. It starts open where there is room. */
export function startsOpen(row: BreakdownRow): boolean {
  return row.children.length > 0 && row.attention !== '';
}
