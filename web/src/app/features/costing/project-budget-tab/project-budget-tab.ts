import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../../core/notifications/toast-service';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { formatMoney } from '../../../shared/presentation/money';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Control } from '../../../shared/ui/form-field/control';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { Pager } from '../../../shared/ui/pager/pager';
import { SearchBox } from '../../../shared/ui/search-box/search-box';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { contractPriceOf } from '../../projects/contract-price';
import { ProjectContext } from '../../projects/project-context';
import { CostingApi } from '../costing-api';
import { costSummaryExportUrl, budgetLinesExportUrl } from '../costing-exports';
import { CostingReferenceState } from '../costing-reference';
import { BudgetLine } from '../costing.models';
import { SEARCH_FROM, describeTotals, voidedSwitch } from '../list-totals';
import { FilterToggle } from '../ui/filter-toggle';
import { LineDialog } from '../ui/line-dialog';
import { ReasonDialog } from '../../../shared/ui/reason-dialog/reason-dialog';
import { BudgetLinesList } from './budget-lines-list';
import { BudgetState } from './budget-state';
import { CostBreakdown } from './cost-breakdown';

type DialogState = { readonly kind: 'add' } | { readonly kind: 'edit'; readonly line: BudgetLine };

const LINES = { one: 'line', many: 'lines' };

/**
 * A project's Budget: what each part of the work was given, has cost and has on order, what is left, and the budget lines behind it.
 * People with `costs.write` can add, edit and void lines unless the project is archived or its budget is locked; everyone else sees the
 * same figures without the buttons.
 */
@Component({
  selector: 'app-project-budget-tab',
  imports: [
    RouterLink,
    ApiErrorAlert,
    Button,
    Control,
    EmptyState,
    FormField,
    Icon,
    Pager,
    SearchBox,
    Skeleton,
    FilterToggle,
    LineDialog,
    ReasonDialog,
    BudgetLinesList,
    CostBreakdown,
  ],
  providers: [BudgetState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-budget-tab.html',
  styleUrls: ['../ui/list-chrome.scss', './project-budget-tab.scss'],
})
export class ProjectBudgetTab {
  protected readonly state = inject(BudgetState);
  protected readonly context = inject(ProjectContext);
  protected readonly referenceState = inject(CostingReferenceState);
  private readonly session = inject(SessionState);
  private readonly api = inject(CostingApi);
  private readonly toast = inject(ToastService);

  /** Holds costs.write (an archived project still turns writing off, below). */
  private readonly mayWrite = this.session.permit(Permission.costsWrite);
  /** A locked budget changes only through change orders, so the line controls give way to one line saying so. */
  protected readonly budgetLocked = computed(
    () => this.context.project().budgetBaselineLocked === true,
  );
  protected readonly canWrite = computed(
    () => this.mayWrite() && !this.context.isArchived() && !this.budgetLocked(),
  );
  /** Says why the buttons are missing, to the people who would otherwise have them. */
  protected readonly archivedNote = computed(() => this.mayWrite() && this.context.isArchived());
  protected readonly lockedNote = computed(() => !this.context.isArchived() && this.budgetLocked());
  /** Whether the person is the kind who adds to a locked budget (through a change order), so the note can say who else must. */
  protected readonly mayChangeBudget = this.mayWrite;
  protected readonly canSeeChanges = this.session.permit(Permission.changeOrdersRead);

  protected readonly filtersOpen = signal(this.state.activeFilterCount() > 0);
  protected readonly dialog = signal<DialogState | null>(null);
  protected readonly removing = signal<BudgetLine | null>(null);

  protected readonly subProjects = this.context.subProjects;
  protected readonly divisions = this.referenceState.divisions;
  protected readonly itemTypes = this.referenceState.itemTypes;

  /** Anything to show about the project's money: something budgeted, or something spent. */
  protected readonly hasPosition = computed(() => {
    const summary = this.state.summary();
    return summary !== undefined && summary.position.health !== 'NoActivity';
  });

  /** The margins, worked out by the server, when the project has a contract price. */
  protected readonly margins = computed(() => {
    const summary = this.state.summary();
    if (!summary || contractPriceOf(summary.contractPriceMinor) === null) return null;
    const currency = this.session.currencyCode();
    const show = (minor: number | null) => ({
      text: minor === null ? '' : formatMoney(minor, currency),
      negative: minor !== null && minor < 0,
    });
    const onBudget = show(summary.budgetMarginMinor);
    return {
      answer: `${onBudget.text} if it finishes on budget`,
      soFar: show(summary.marginAfterActualMinor),
      onBudget,
      vatNote: summary.basis === 'ExcludingVat',
    };
  });

  /** No budget line yet and nothing filtered away: the screen says so once, with the one next step. */
  protected readonly noBudgetYet = computed(
    () =>
      !this.state.loadingFirst() &&
      !this.state.error() &&
      this.state.result() !== undefined &&
      this.state.total() === 0 &&
      this.state.voidedCount() === 0 &&
      !this.state.narrowed(),
  );

  protected readonly showTools = computed(
    () => this.state.total() >= SEARCH_FROM || this.state.narrowed(),
  );
  protected readonly totals = computed(() =>
    describeTotals(this.state.result(), this.session.currencyCode(), {
      ...LINES,
      filtered: this.state.narrowed(),
      withVoided: this.state.showsVoided(),
    }),
  );
  protected readonly voidedSwitch = computed(() =>
    voidedSwitch(this.state.voidedCount(), this.state.showsVoided(), LINES),
  );

  protected readonly budgetCsv = computed(() => {
    const id = this.context.projectId();
    return id ? budgetLinesExportUrl(id, this.state.filters()) : '';
  });
  protected readonly summaryCsv = computed(() => {
    const id = this.context.projectId();
    return id ? costSummaryExportUrl(id) : '';
  });

  constructor() {
    void this.referenceState.load();
  }

  /** "Assign to a division" on the unassigned group: take the person to the budget lines, where each line's division is edited. */
  protected showLinesToAssign(): void {
    document.getElementById('lines-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected openAdd(): void {
    this.dialog.set({ kind: 'add' });
  }

  protected openEdit(line: BudgetLine): void {
    this.dialog.set({ kind: 'edit', line });
  }

  protected editing(): BudgetLine | null {
    const state = this.dialog();
    return state?.kind === 'edit' ? state.line : null;
  }

  /** The dialog saved a line: close it and fetch the lines and the position again. */
  protected saved(): void {
    this.dialog.set(null);
    this.state.reload();
  }

  protected readonly performRemove = (reason: string) => {
    const line = this.removing();
    if (!line) throw new Error('No budget line is being removed.');
    return this.api.removeBudgetLine(line.id, reason, line.version);
  };

  protected removed(): void {
    this.removing.set(null);
    this.toast.success('Budget line voided.');
    this.state.reload();
  }

  protected removalOutdated(): void {
    this.removing.set(null);
    this.state.reload();
  }

  protected setDivision(value: string): void {
    this.state.query.set({ division: Number(value) || 0 });
  }

  protected setItemType(value: string): void {
    this.state.query.set({ itemType: value as '' | BudgetLine['itemType'] });
  }

  protected setSubProject(value: string): void {
    this.state.query.set({ subProject: value });
  }
}
