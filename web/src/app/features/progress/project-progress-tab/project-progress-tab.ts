import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { protectUnsavedWork } from '../../../core/navigation/unsaved-work';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { formatMoney } from '../../../shared/presentation/money';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { Viewport } from '../../../shared/ui/viewport/viewport';
import { SegmentOption, SegmentedControl } from '../../costing/ui/segmented-control';
import { ProjectContext } from '../../projects/project-context';
import { ScheduleView } from '../../schedule/schedule-view/schedule-view';
import { INLINE_LINE_LIMIT } from '../progress-api';
import { wholePercent } from '../progress-presentation';
import { ProgressState, divisionKey } from '../progress-state';
import { ProgressView, injectProgressView } from '../progress-view';
import { ProgressDivision, ProgressLine } from '../progress.models';
import { ProgressHistoryDialog } from '../ui/progress-history-dialog';
import { ProgressLineRow } from './progress-line-row';
import { ProgressSave } from './progress-save';
import { ProgressStanding } from './progress-standing';

/**
 * A project's Progress tab: how much of each budget line is built, and where that says the project will finish. The lines are grouped by
 * division (each folds). People with `progress.write` move a slider or type the percent, see at once what it does to the finish, and save
 * everything changed together; everyone else sees the figures. An archived project is read-only. The server works out every figure, the
 * ones that are only being tried included; this tab only shows them.
 *
 * People who may read the schedule switch between "Update progress" and "Schedule" (the router keeps the choice in `?view=`);
 * the Schedule view lists the planned activities and draws the S-curve.
 */
@Component({
  selector: 'app-project-progress-tab',
  imports: [
    RouterLink,
    ApiErrorAlert,
    Button,
    EmptyState,
    Icon,
    ProgressHistoryDialog,
    ProgressLineRow,
    ProgressSave,
    ProgressStanding,
    ScheduleView,
    SegmentedControl,
    Skeleton,
  ],
  providers: [ProgressState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-progress-tab.html',
  styleUrl: './project-progress-tab.scss',
})
export class ProjectProgressTab {
  protected readonly state = inject(ProgressState);
  /** Percentages typed and not saved: leaving the tab asks first. */
  readonly canLeave = protectUnsavedWork(computed(() => this.state.changedCount() > 0));
  private readonly context = inject(ProjectContext);
  private readonly session = inject(SessionState);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly viewport = inject(Viewport);

  protected readonly view = injectProgressView();
  protected readonly canSchedule = this.session.permit(Permission.scheduleRead);

  private readonly mayWrite = this.session.permit(Permission.progressWrite);
  protected readonly canWrite = computed(() => this.mayWrite() && !this.context.isArchived());
  /** Says why the editing is missing, to the people who would otherwise have it. */
  protected readonly archivedNote = computed(() => this.mayWrite() && this.context.isArchived());
  protected readonly projectId = this.context.projectId;
  /** Whether the person can do something about a project with no budget. */
  protected readonly canBudget = computed(
    () => this.session.can(Permission.costsWrite) && !this.context.isArchived(),
  );
  protected readonly noLinesMessage = computed(() => {
    if (this.context.isArchived())
      return 'Progress is recorded against budget lines, and this project was archived without any.';
    return this.canBudget()
      ? 'Progress is recorded against budget lines, so the budget comes first.'
      : 'Progress is recorded against budget lines. A cost engineer can add them.';
  });
  /** "Update progress" for the people who record it, plain "Progress" for those who only read it. */
  protected readonly viewOptions = computed<readonly SegmentOption<ProgressView>[]>(() => [
    { value: 'progress', label: this.canWrite() ? 'Update progress' : 'Progress' },
    { value: 'schedule', label: 'Schedule' },
  ]);

  protected readonly noLines = computed(() => {
    const report = this.state.report();
    return report !== undefined && report.divisions.length === 0;
  });

  /** Something typed is not saved yet. */
  protected readonly changing = computed(() => this.state.changedCount() > 0);

  /** The two figures a narrow screen keeps in sight: what is built, and where that says the project will finish. */
  protected readonly standing = computed(() => {
    const report = this.state.report();
    const value = this.state.tried() ?? (report?.hasProgress ? report.earnedValue : null);
    if (!value) return { built: 'Nothing recorded yet', finish: '' };
    return {
      built: `${wholePercent(value.percentCompleteBps) || '0%'} built`,
      finish: `Likely finish ${formatMoney(value.forecastMinor, this.session.currencyCode())}`,
    };
  });

  /** "2 lines never updated": what makes the finish read too high. */
  protected readonly neverUpdated = computed(() => {
    const report = this.state.report();
    const count = (report?.divisions ?? []).reduce((sum, item) => sum + (item.notUpdatedCount ?? 0), 0);
    return report?.hasProgress && count > 0
      ? `${count} ${count === 1 ? 'line' : 'lines'} never updated`
      : '';
  });

  // ---- Divisions: folded or open, and how many lines of each are drawn ------------------------------------------------------

  private readonly toggled = signal<ReadonlyMap<string, boolean>>(new Map());

  protected readonly divisions = computed(() => {
    const report = this.state.report();
    if (!report) return [];
    const total = report.divisions.reduce((sum, division) => sum + division.lineCount, 0);
    const openByDefault = total <= INLINE_LINE_LIMIT;
    const toggled = this.toggled();
    return report.divisions.map((division) => {
      const key = divisionKey(division);
      const fetched = this.state.linesOf(division);
      const shown = fetched?.lines ?? [];
      const loadedCount = this.state.loadedCount(division);
      return {
        key,
        division,
        open: toggled.get(key) ?? (openByDefault || this.state.hasEditsIn(division)),
        shown,
        loadedCount,
        hidden: Math.max(0, division.lineCount - loadedCount),
        loading: fetched?.loading ?? false,
        failure: fetched?.error ?? null,
        about: this.aboutDivision(division),
        // A division with one line is that line: no heading to open first.
        only: division.lineCount === 1 && division.lines.length === 1 ? division.lines[0]! : null,
      };
    });
  });

  constructor() {
    // An open division shows its lines: fetch the first page as soon as it is open (and not yet fetched).
    effect(() => {
      for (const item of this.divisions()) {
        if (item.open && item.loadedCount === 0 && !item.loading && !item.failure && item.division.lineCount > 0)
          untracked(() => void this.state.load(item.division));
      }
    });
  }

  protected readonly historyOf = signal<ProgressLine | null>(null);

  protected toggle(key: string, open: boolean): void {
    this.toggled.set(new Map(this.toggled()).set(key, !open));
  }

  protected showMore(division: ProgressDivision): void {
    void this.state.load(division, true);
  }

  /** "₱1,200,000.00 worth of ₱4,000,000.00, 3 lines, 1 never updated". */
  private aboutDivision(division: ProgressDivision): string {
    const money = (minor: number) => formatMoney(minor, this.session.currencyCode());
    const never = division.notUpdatedCount ?? 0;
    return [
      `${money(division.earnedMinor)} worth of ${money(division.budgetMinor)}`,
      `${division.lineCount} ${division.lineCount === 1 ? 'line' : 'lines'}`,
      never > 0 ? `${never} never updated` : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  protected whole(bps: number | null): string {
    return wholePercent(bps);
  }

  protected countLabel(): string {
    const count = this.state.changedCount();
    return `${count} ${count === 1 ? 'line' : 'lines'} changed`;
  }

  // ---- Events ---------------------------------------------------------------------------------------------------------------

  protected show(view: ProgressView): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: view === 'schedule' ? 'schedule' : null },
      queryParamsHandling: 'merge',
    });
  }

}
