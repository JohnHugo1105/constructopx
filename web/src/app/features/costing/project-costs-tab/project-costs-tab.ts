import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { whenAskedToRecord } from '../../../core/navigation/start-recording';
import { ToastService } from '../../../core/notifications/toast-service';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Control } from '../../../shared/ui/form-field/control';
import { FormField } from '../../../shared/ui/form-field/form-field';
import { Icon } from '../../../shared/ui/icon/icon';
import { Pager } from '../../../shared/ui/pager/pager';
import { SearchBox } from '../../../shared/ui/search-box/search-box';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ProjectContext } from '../../projects/project-context';
import { CostingApi } from '../costing-api';
import { costEntriesExportUrl } from '../costing-exports';
import { CostingReferenceState } from '../costing-reference';
import { CostEntry } from '../costing.models';
import { COST_ORIGINS } from '../list-fields';
import { SEARCH_FROM, describeTotals, voidedSwitch } from '../list-totals';
import { presentOrigin } from '../costing-labels';
import { FilterToggle } from '../ui/filter-toggle';
import { ExistingInvoice, LineDialog } from '../ui/line-dialog';
import { ReasonDialog } from '../../../shared/ui/reason-dialog/reason-dialog';
import { CostEntriesList } from './cost-entries-list';
import { CostsState } from './costs-state';

type DialogState = { readonly kind: 'add'; readonly forOrderId?: string } | { readonly kind: 'edit'; readonly entry: CostEntry };

const COSTS = { one: 'cost', many: 'costs' };

/**
 * A project's Costs tab: what the project has actually spent, with filters and the totals of everything that matches. Entries
 * made by payroll or stock say where to correct them. People with `costs.write` can record, edit and void manual costs unless
 * the project is archived; everyone else sees the same entries without the buttons.
 */
@Component({
  selector: 'app-project-costs-tab',
  imports: [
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
    CostEntriesList,
  ],
  providers: [CostsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-costs-tab.html',
  styleUrl: '../ui/list-chrome.scss',
})
export class ProjectCostsTab {
  protected readonly state = inject(CostsState);
  protected readonly context = inject(ProjectContext);
  protected readonly referenceState = inject(CostingReferenceState);
  private readonly session = inject(SessionState);
  private readonly api = inject(CostingApi);
  private readonly toast = inject(ToastService);

  /** Holds costs.write (an archived project still turns writing off, below). */
  private readonly mayWrite = this.session.permit(Permission.costsWrite);
  protected readonly canWrite = computed(() => this.mayWrite() && !this.context.isArchived());
  /** Says who can record costs, to a person who cannot, so the tab never ends with no button and no reason. */
  protected readonly readOnlyNote = computed(() => !this.mayWrite());
  /** Says why the buttons are missing, to the people who would otherwise have them. */
  protected readonly archivedNote = computed(() => this.mayWrite() && this.context.isArchived());

  protected readonly filtersOpen = signal(this.state.activeFilterCount() > 0);
  protected readonly dialog = signal<DialogState | null>(null);
  protected readonly voiding = signal<CostEntry | null>(null);

  protected readonly subProjects = this.context.subProjects;
  protected readonly divisions = this.referenceState.divisions;
  protected readonly itemTypes = this.referenceState.itemTypes;
  protected readonly origins = COST_ORIGINS.map((origin) => ({
    value: origin,
    label: presentOrigin(origin).label,
  }));

  /** No entry at all and nothing filtered away: the screen says so once, with the one next step. */
  protected readonly noCostsYet = computed(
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
      ...COSTS,
      filtered: this.state.narrowed(),
      withVoided: this.state.showsVoided(),
    }),
  );
  protected readonly voidedSwitch = computed(() =>
    voidedSwitch(this.state.voidedCount(), this.state.showsVoided(), COSTS),
  );

  protected readonly costsCsv = computed(() => {
    const id = this.context.projectId();
    return id ? costEntriesExportUrl(id, this.state.filters()) : '';
  });

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  constructor() {
    void this.referenceState.load();
    whenAskedToRecord(() => {
      if (this.canWrite()) this.openAdd();
    });
    // "Record invoice" on a purchase order lands here with the order named: open Record a cost already matched to it, then drop the
    // address's query so a reload or the back button does not open it again.
    const orderId = this.route.snapshot.queryParamMap.get('recordInvoiceFor');
    if (orderId) {
      if (this.canWrite()) this.dialog.set({ kind: 'add', forOrderId: orderId });
      void this.router.navigate([], { queryParams: { recordInvoiceFor: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
  }

  protected openAdd(): void {
    this.dialog.set({ kind: 'add' });
  }

  protected openEdit(entry: CostEntry): void {
    this.dialog.set({ kind: 'edit', entry });
  }

  protected forOrder(): string | null {
    const state = this.dialog();
    return state?.kind === 'add' ? (state.forOrderId ?? null) : null;
  }

  protected editing(): CostEntry | null {
    const state = this.dialog();
    return state?.kind === 'edit' ? state.entry : null;
  }

  /** The dialog saved an entry: close it and fetch the list again. */
  protected saved(): void {
    this.dialog.set(null);
    this.state.reload();
  }

  /** The person chose to look at the entry that already holds the invoice: the list shows it. */
  protected showExisting(invoice: ExistingInvoice): void {
    this.dialog.set(null);
    this.filtersOpen.set(invoice.date !== null);
    this.state.showExisting(invoice);
  }

  protected readonly performVoid = (reason: string) => {
    const entry = this.voiding();
    if (!entry) throw new Error('No cost is being voided.');
    return this.api.voidCostEntry(entry.id, reason, entry.version);
  };

  protected voided(): void {
    this.voiding.set(null);
    this.toast.success('Cost voided.');
    this.state.reload();
  }

  protected voidOutdated(): void {
    this.voiding.set(null);
    this.state.reload();
  }

  protected setDivision(value: string): void {
    this.state.query.set({ division: Number(value) || 0 });
  }

  protected setItemType(value: string): void {
    this.state.query.set({ itemType: value as '' | CostEntry['itemType'] });
  }

  protected setOrigin(value: string): void {
    this.state.query.set({ origin: value as '' | CostEntry['origin'] });
  }

  protected setSubProject(value: string): void {
    this.state.query.set({ subProject: value });
  }
}
