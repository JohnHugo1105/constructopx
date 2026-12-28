import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { initialsOf } from '../../shared/presentation/initials';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { AssignDialog, AssignTarget } from './assign-dialog';
import { injectProjectChoices } from './project-choices';
import { COMMON_WORKER_FILTERS, FORMER_WORKER_FILTERS, WORKER_STATUS, WorkerFilter, filterLabel } from './worker-status';
import { WorkersState } from './workers-state';

/**
 * The people who work for the company: search, status chips, a project filter and one row for each person, paged by the server. A state is said
 * only when it is not "Active". It never shows pay. People who manage workers can ask to post several to a project: the rows then get tick
 * boxes, and the step waits at the bottom of the screen.
 */
@Component({
  selector: 'app-workers-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    SearchBox,
    Button,
    Icon,
    StatusChip,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
    AssignDialog,
  ],
  providers: [WorkersState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workers-page.html',
  styleUrl: './workers-page.scss',
})
export class WorkersPage {
  protected readonly state = inject(WorkersState);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);
  protected readonly choices = injectProjectChoices();

  protected readonly canManage = this.session.permit(Permission.workforceManage);
  /** The time clock's review (and, from it, the badges) is one step away for the people who use it. */
  protected readonly canIssueBadges = this.session.permit(Permission.timeClockManage);
  protected readonly commonFilters = COMMON_WORKER_FILTERS;
  protected readonly formerFilters = FORMER_WORKER_FILTERS;
  /** The rarely used statuses stay folded away until asked for, or while one of them is the active filter. */
  private readonly formerOpened = signal(false);
  protected readonly showFormer = computed(
    () => this.formerOpened() || FORMER_WORKER_FILTERS.includes(this.state.query.values().status as WorkerFilter),
  );
  protected toggleFormer(): void {
    this.formerOpened.update((open) => !open);
  }
  protected readonly filterLabel = filterLabel;

  /** The workers ticked for a crew posting: id and the version the list showed. */
  protected readonly selected = signal<
    ReadonlyMap<string, AssignTarget & { readonly name: string }>
  >(new Map());
  /** The rows show tick boxes in place of links, to post several people together. */
  protected readonly picking = signal(false);
  protected readonly assigning = signal(false);

  /** Only worth offering when there is more than one project to tell apart. */
  protected readonly showProjectFilter = computed(
    () => this.choices.projects().length > 1 || this.state.query.values().project !== '',
  );

  /** There are no workers at all, so there is nothing to search or filter yet: the page offers the one next step. */
  protected readonly nothingYet = computed(
    () =>
      !this.state.loadingFirst() &&
      !this.state.error() &&
      this.state.total() === 0 &&
      !this.state.query.isFiltered(),
  );

  protected readonly rows = computed(() =>
    this.state.items().map((worker) => ({
      id: worker.id,
      name: worker.fullName,
      initials: initialsOf(worker.fullName),
      about: `${worker.designation ?? 'No designation'}, ${worker.employeeNumber}`,
      status: worker.status === 'Active' ? null : WORKER_STATUS[worker.status],
      project: worker.currentProjectName ?? 'Not posted to a project',
      posted: worker.currentProjectName !== null,
      version: worker.version,
    })),
  );

  protected readonly totalLabel = computed(() => {
    const total = this.state.total();
    return total === 1 ? '1 worker' : `${total} workers`;
  });
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly selectedLabel = computed(() => {
    const count = this.selectedCount();
    return count === 1 ? '1 worker selected' : `${count} workers selected`;
  });
  protected readonly allOnPageSelected = computed(
    () => this.rows().length > 0 && this.rows().every((row) => this.selected().has(row.id)),
  );
  protected readonly targets = computed<readonly AssignTarget[]>(() =>
    Array.from(this.selected().values()).map(({ id, version }) => ({ id, version })),
  );
  protected readonly targetSummary = computed(() => {
    const picked = Array.from(this.selected().values());
    const first = picked[0];
    return picked.length === 1 && first ? first.name : `${picked.length} workers`;
  });

  protected isSelected(id: string): boolean {
    return this.selected().has(id);
  }

  protected toggle(row: { id: string; name: string; version: number }, on: boolean): void {
    const next = new Map(this.selected());
    if (on) next.set(row.id, { id: row.id, name: row.name, version: row.version });
    else next.delete(row.id);
    this.selected.set(next);
  }

  protected toggleAll(on: boolean): void {
    const next = new Map(this.selected());
    for (const row of this.rows()) {
      if (on) next.set(row.id, { id: row.id, name: row.name, version: row.version });
      else next.delete(row.id);
    }
    this.selected.set(next);
  }

  protected stopPicking(): void {
    this.picking.set(false);
    this.selected.set(new Map());
  }

  protected assigned(): void {
    this.assigning.set(false);
    this.stopPicking();
    this.toast.success('Workers assigned.');
    this.state.reload();
  }

  protected isChecked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected projectFilter(event: Event): void {
    this.state.query.set({ project: (event.target as HTMLSelectElement).value });
  }
}
