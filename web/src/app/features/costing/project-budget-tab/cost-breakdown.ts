import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { SessionState } from '../../../core/session/session-state';
import { formatMoney } from '../../../shared/presentation/money';
import { Button } from '../../../shared/ui/button/button';
import { Icon } from '../../../shared/ui/icon/icon';
import { ScrollRegion } from '../../../shared/ui/scroll-region/scroll-region';
import { StatusChip } from '../../../shared/ui/status-chip/status-chip';
import { Viewport } from '../../../shared/ui/viewport/viewport';
import { CostSummary } from '../costing.models';
import { describeBasis, describeRemaining } from '../figures';
import { BudgetSlice, HealthPresentation, presentSlice, presentStatus } from '../health';
import { BudgetBar } from '../ui/budget-bar';
import { injectMinWidth } from '../../../shared/ui/viewport/container-width';
import { SegmentedControl } from '../ui/segmented-control';
import {
  BreakdownRow,
  BreakdownView,
  availableViews,
  breakdownRows,
  startsOpen,
} from './breakdown-rows';

type State = Pick<HealthPresentation, 'label' | 'tone' | 'icon'>;

interface FigureView {
  readonly budget: string;
  readonly spent: string;
  readonly ordered: string;
  /** A zero is written quieter, so the amounts that matter stand out. */
  readonly nothingSpent: boolean;
  readonly nothingOrdered: boolean;
  /** What is still free once what is ordered is counted, or how far past the budget it goes. */
  readonly left: string;
  readonly over: boolean;
  /** "₱57,000.00 left of ₱840,000.00". */
  readonly words: string;
  /** The same without the budget, for a work item under its division: "₱57,000.00 left". */
  readonly short: string;
  readonly state: State;
  readonly bar: {
    readonly budget: number;
    readonly spent: number;
    readonly ordered: number;
  } | null;
}

interface RowView {
  readonly row: BreakdownRow;
  readonly figures: FigureView;
  readonly open: boolean;
  readonly children: readonly { readonly row: BreakdownRow; readonly figures: FigureView }[];
}

const NOT_ASSIGNED: State = { label: 'Not assigned', tone: 'neutral', icon: 'minus-circle' };

/**
 * Where a project's money goes against its budget: by division (each opens to its work items), by sub-project or by type, with the whole
 * project under it. What is ordered counts as gone, so "Left" is what is really free. A division with something inside that needs a look
 * says so on its row, and starts open where there is room. A table on wide screens and rows on phones.
 */
@Component({
  selector: 'app-cost-breakdown',
  imports: [NgTemplateOutlet, Button, Icon, StatusChip, BudgetBar, ScrollRegion, SegmentedControl],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cost-breakdown.html',
  styleUrl: './cost-breakdown.scss',
})
export class CostBreakdown {
  readonly summary = input.required<CostSummary>();
  /** Whether the person can edit budget lines, so the group with no division offers "Assign to a division". */
  readonly canAssign = input(false);
  readonly assignRequested = output<void>();

  protected readonly viewport = inject(Viewport);
  /** The columns need about this much room; with less the parts are rows, so nothing hides behind a sideways scroll. */
  protected readonly roomForTable = injectMinWidth(52);
  private readonly session = inject(SessionState);

  protected readonly basisLine = computed(() => describeBasis(this.summary().basis));

  protected readonly choices = computed(() => availableViews(this.summary()));
  private readonly chosen = signal<BreakdownView>('division');
  /** The view on show: the one picked, unless the project no longer offers it. */
  protected readonly view = computed(() => {
    const picked = this.chosen();
    return this.choices().some((choice) => choice.value === picked) ? picked : 'division';
  });

  /** Orders are known by division and work item only; the other two views compare the budget with what is spent. */
  protected readonly showsOrdered = computed(
    () =>
      this.view() === 'division' && this.summary().byDivision.some((row) => row.committedMinor > 0),
  );
  /** Orders exist that this view cannot place, so what is not spent yet may be promised to someone: it is not called "left". */
  private readonly ordersUnseen = computed(
    () => this.view() !== 'division' && this.summary().commitments !== null,
  );
  protected readonly leftHeading = computed(() => (this.ordersUnseen() ? 'Not spent yet' : 'Left'));

  /** Parts the person opened or closed by hand; the rest follow the default. */
  private readonly overrides = signal<ReadonlyMap<string, boolean>>(new Map());

  protected readonly rows = computed<RowView[]>(() => {
    const roomy = this.viewport.isTablet();
    return breakdownRows(this.summary(), this.view()).map((row) => ({
      row,
      figures: this.describe(
        row.figures,
        row.unassigned ? NOT_ASSIGNED : presentSlice(row.figures),
        row.unassigned,
      ),
      open: this.overrides().get(row.key) ?? (roomy && startsOpen(row)),
      children: row.children.map((child) => ({
        row: child,
        figures: this.describe(child.figures, presentSlice(child.figures)),
      })),
    }));
  });

  /** The last row: the project as a whole, with the one verdict the Projects page and the Overview give it. */
  protected readonly whole = computed(() => {
    const { position, commitments, healthSignal } = this.summary();
    const byDivision = this.view() === 'division';
    return this.describe(
      {
        ...position,
        committedMinor: commitments?.committedMinor ?? 0,
        forecastRemainingMinor:
          byDivision && commitments ? commitments.forecastRemainingMinor : position.remainingMinor,
      },
      presentStatus(healthSignal, position.health, this.session.currencyCode()),
    );
  });

  protected readonly heading = computed(() => {
    switch (this.view()) {
      case 'division':
        return 'Division';
      case 'subProject':
        return 'Sub-project';
      case 'itemType':
        return 'Type';
    }
  });

  protected show(view: BreakdownView): void {
    this.chosen.set(view);
  }

  protected toggle(key: string, currentlyOpen: boolean): void {
    this.overrides.update((map) => new Map(map).set(key, !currentlyOpen));
  }

  private describe(slice: BudgetSlice, state: State, unassigned = false): FigureView {
    const currency = this.session.currencyCode();
    const money = (minor: number) => formatMoney(minor, currency);
    const ordered = slice.committedMinor ?? 0;
    const figures = {
      budget: money(slice.budgetMinor),
      spent: money(slice.actualMinor),
      ordered: money(ordered),
      nothingSpent: slice.actualMinor === 0,
      nothingOrdered: ordered === 0,
      state,
    };
    if (unassigned) {
      // Not an overrun: the budget and the costs here just have no division yet, so they cannot be compared with each other.
      return {
        ...figures,
        left: '–',
        over: false,
        words: `${figures.spent} spent`,
        short: '',
        bar: null,
      };
    }
    const free = slice.forecastRemainingMinor ?? slice.remainingMinor;
    const left = describeRemaining(free, currency);
    const over = left.over;
    const unseen = this.ordersUnseen();
    return {
      ...figures,
      left: left.text,
      over,
      words: over
        ? slice.budgetMinor === 0
          ? `${money(-free)} with no budget`
          : `${money(-free)} over its ${figures.budget}`
        : unseen
          ? `${money(free)} of ${figures.budget} not spent yet`
          : `${money(free)} left of ${figures.budget}`,
      short: over ? `${money(-free)} over` : `${money(free)} ${unseen ? 'not spent yet' : 'left'}`,
      bar: { budget: slice.budgetMinor, spent: slice.actualMinor, ordered },
    };
  }
}
