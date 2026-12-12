import { DestroyRef, Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, forkJoin } from 'rxjs';
import { ApiError, asApiError } from '../../core/api/api-error';
import { ToastService } from '../../core/notifications/toast-service';
import { SessionState } from '../../core/session/session-state';
import { todayIn } from '../../shared/presentation/business-time';
import { ClientRequestId } from '../../shared/request-id';
import { latestValue } from '../costing/resource-helpers';
import { ProjectContext } from '../projects/project-context';
import {
  LineDraft,
  LineProblems,
  buildRequest,
  draftBps,
  isChanged,
  percentProblem,
  placeServerErrors,
  steppedText,
} from './progress-draft';
import { ProgressApi } from './progress-api';
import { injectProgressView } from './progress-view';
import { Progress, ProgressDivision, ProgressLine } from './progress.models';

/** Lines fetched at a time for one division. */
export const LINES_PER_PAGE = 40;

/** The lines of one division that have been fetched so far. */
export interface DivisionLines {
  readonly lines: readonly ProgressLine[];
  readonly loading: boolean;
  readonly error: ApiError | null;
}

interface FetchedDivision extends DivisionLines {
  readonly pages: number;
  readonly failedRange?: { readonly fromPage: number; readonly throughPage: number };
}

interface DivisionRequest {
  readonly throughPage: number;
  refresh?: { readonly report: Progress; readonly division: ProgressDivision; readonly throughPage: number };
}

export function divisionKey(division: ProgressDivision): string {
  return division.division === null ? 'unclassified' : `division-${division.division}`;
}

/**
 * The Progress tab's data and its unsaved edits. The report (percent by line, earned value) comes from the server and is shown
 * as it arrives. What a person types stays here as a draft until they press Save progress; one save records every changed line
 * together, all or nothing. Provide it on the tab.
 */
@Injectable()
export class ProgressState {
  private readonly api = inject(ProgressApi);
  private readonly context = inject(ProjectContext);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** The report is read only while the progress view shows; coming back from the schedule reads it again (a plan change moves it). */
  private readonly view = injectProgressView();

  private readonly resource = rxResource({
    params: () => (this.view() === 'progress' ? (this.context.projectId() ?? undefined) : undefined),
    stream: ({ params }) => this.api.get(params),
  });

  private readonly latestReport = latestValue<Progress>(this.resource);
  readonly report = computed(() => {
    const report = this.latestReport();
    return report?.projectId === this.context.projectId() ? report : undefined;
  });
  readonly loadingFirst = computed(() => this.resource.isLoading() && this.report() === undefined);
  readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });

  /**
   * The report carries each division's totals and line count; its lines are fetched one page at a time, when a division is opened,
   * so a project with thousands of budget lines never sends them all at once.
   */
  private readonly fetched = linkedSignal<string | null, ReadonlyMap<string, FetchedDivision>>({
    source: this.context.projectId,
    computation: () => new Map(),
  });
  private readonly requests = linkedSignal<string | null, Map<string, DivisionRequest>>({
    source: this.context.projectId,
    computation: () => new Map(),
  });

  /** Every line fetched so far, in the order shown, for building a request and counting changes. */
  readonly lines = computed<readonly ProgressLine[]>(() =>
    (this.report()?.divisions ?? []).flatMap((division) => this.linesOf(division)?.lines ?? []),
  );

  linesOf(division: ProgressDivision): DivisionLines | undefined {
    if (division.lines.length === division.lineCount) {
      return { lines: division.lines, loading: false, error: null };
    }
    return this.fetched().get(divisionKey(division));
  }

  /** Fetches the first page of a division's lines (once), or the next page when `more` is set. */
  async load(division: ProgressDivision, more = false): Promise<void> {
    const report = this.report();
    if (!report?.divisions.includes(division) || division.lines.length === division.lineCount) return;
    const key = divisionKey(division);
    const current = this.fetched().get(key);
    if (this.requests().has(key) || (current && !more && !current.error)) return;
    if (current?.failedRange) {
      await this.readPages(report, division, current.failedRange.fromPage, current.failedRange.throughPage);
      return;
    }
    const page = (current?.pages ?? 0) + 1;
    await this.readPages(report, division, page, page);
  }

  /** Read previously fetched pages against the new report after any in-flight load for that division. */
  private refreshFetched(report: Progress): void {
    const scope = this.requests();
    for (const division of report.divisions) {
      if (division.lines.length === division.lineCount) continue;
      const key = divisionKey(division);
      const previous = this.fetched().get(key);
      if (!previous) continue;
      const active = scope.get(key);
      const throughPage = Math.min(
        Math.max(1, active?.throughPage ?? previous.pages),
        Math.ceil(division.lineCount / LINES_PER_PAGE),
      );
      if (active) active.refresh = { report, division, throughPage };
      else void this.readPages(report, division, 1, throughPage);
    }
  }

  private readPages(report: Progress, division: ProgressDivision, fromPage: number, throughPage: number): Promise<void> {
    const key = divisionKey(division);
    const scope = this.requests();
    const previous = this.fetched().get(key) ?? { lines: [], pages: 0, loading: false, error: null };
    const pending = { ...previous, loading: true, error: null };
    this.setFetched(key, pending);

    const request: DivisionRequest = { throughPage };
    scope.set(key, request);
    return firstValueFrom(forkJoin(
      Array.from({ length: throughPage - fromPage + 1 }, (_, index) =>
        this.api.lines(report.projectId, division.division, fromPage + index, LINES_PER_PAGE, report.asOfDate),
      ),
    ))
      .then(
        (pages) => {
          if (!this.isCurrent(report, scope)) return;
          const lines = new Map<string, ProgressLine>();
          if (fromPage > 1) for (const line of previous.lines) lines.set(line.budgetLineId, line);
          for (const page of pages) for (const line of page.items) lines.set(line.budgetLineId, line);
          // An edited line can fall beyond the refreshed pages if someone added or moved a budget line meanwhile.
          for (const line of previous.lines) {
            if (!lines.has(line.budgetLineId) && this.drafts().has(line.budgetLineId)) {
              lines.set(line.budgetLineId, line);
            }
          }
          this.setFetched(key, { lines: [...lines.values()], pages: throughPage, loading: false, error: null });
        },
        (failure: unknown) => {
          if (this.isCurrent(report, scope)) {
            this.setFetched(key, {
              ...previous,
              loading: false,
              error: asApiError(failure),
              failedRange: { fromPage, throughPage },
            });
          }
        },
      )
      .finally(() => {
        scope.delete(key);
        if (!this.destroyRef.destroyed && this.requests() === scope && this.fetched().get(key) === pending) {
          this.setFetched(key, previous);
        }
        const refresh = request.refresh;
        if (refresh && this.isCurrent(refresh.report, scope)) {
          void this.readPages(refresh.report, refresh.division, 1, refresh.throughPage);
        }
      });
  }

  private isCurrent(report: Progress, scope: Map<string, DivisionRequest>): boolean {
    return !this.destroyRef.destroyed && this.requests() === scope && this.report() === report;
  }

  private setFetched(key: string, value: FetchedDivision): void {
    this.fetched.update((map) => new Map(map).set(key, value));
  }

  // ---- Unsaved edits --------------------------------------------------------------------------------------------------------

  readonly drafts = linkedSignal<string | null, ReadonlyMap<string, LineDraft>>({
    source: this.context.projectId,
    computation: () => new Map(),
  });

  readonly changedLines = computed(() => {
    const drafts = this.drafts();
    return this.lines().filter((line) => isChanged(line, drafts.get(line.budgetLineId)));
  });
  readonly changedCount = computed(() => this.changedLines().length);

  /** The date the progress is true on; today until the person picks another. */
  private readonly pickedDate = signal<string | null>(null);
  readonly today = computed(() => todayIn(this.session.timeZoneId()));
  readonly asOfDate = computed(() => this.pickedDate() ?? this.today());

  readonly saving = signal(false);
  /** A failure that is not about one field: a stale figure, an archived project, the server being down. */
  readonly saveError = signal<ApiError | null>(null);
  /** The server's messages for lines of the last refused save, and for the form as a whole (the date, the batch). */
  readonly lineProblems = signal<ReadonlyMap<string, LineProblems>>(new Map());
  readonly formProblems = signal<readonly string[]>([]);

  private readonly requestId = new ClientRequestId();

  constructor() {
    effect(() => {
      const report = this.report();
      if (report) untracked(() => this.refreshFetched(report));
    });
  }

  draftOf(lineId: string): LineDraft | undefined {
    return this.drafts().get(lineId);
  }

  setPercentText(line: ProgressLine, text: string): void {
    this.update(line.budgetLineId, { text, note: this.draftOf(line.budgetLineId)?.note ?? '' });
  }

  step(line: ProgressLine, direction: 1 | -1): void {
    this.setPercentText(line, steppedText(line, this.draftOf(line.budgetLineId), direction));
  }

  setNote(line: ProgressLine, note: string): void {
    const draft = this.draftOf(line.budgetLineId);
    if (draft) this.update(line.budgetLineId, { text: draft.text, note });
  }

  setDate(date: string): void {
    this.pickedDate.set(date === '' ? null : date);
    this.formProblems.set([]);
  }

  /** The line's own message about its typed percent, while it is not a percent. */
  localProblem(lineId: string): string | null {
    return percentProblem(this.draftOf(lineId));
  }

  discardAll(): void {
    this.drafts.set(new Map());
    this.clearProblems();
  }

  reload(): void {
    this.resource.reload();
  }

  /** Records every changed line together. Resolves true when it went through. */
  async save(): Promise<boolean> {
    if (this.saving()) return false;
    const projectId = this.context.projectId();
    const drafts = this.drafts();
    // A typed percent that is not a percent is shown on its line and blocks the save.
    if (!projectId || this.changedLines().some((line) => percentProblem(drafts.get(line.budgetLineId)))) return false;
    const request = buildRequest(this.lines(), drafts, this.asOfDate(), this.requestId.current);
    if (!request) return false;

    this.saving.set(true);
    this.clearProblems();
    try {
      const result = await firstValueFrom(this.api.record(projectId, request));
      this.requestId.renew();
      this.drafts.set(new Map());
      this.pickedDate.set(null);
      this.toast.success(
        `Progress saved for ${result.linesUpdated} ${result.linesUpdated === 1 ? 'line' : 'lines'}.`,
      );
      this.resource.reload();
      return true;
    } catch (failure) {
      const problem = asApiError(failure);
      if (problem.isValidation && !problem.isConflict) {
        const placed = placeServerErrors(problem.errors, request.lines.map((line) => line.budgetLineId));
        this.lineProblems.set(placed.lines);
        this.formProblems.set(placed.form);
        if (placed.lines.size === 0 && placed.form.length === 0) this.saveError.set(problem);
      } else {
        this.saveError.set(problem);
      }
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  private update(lineId: string, draft: LineDraft): void {
    const next = new Map(this.drafts());
    const line = this.lines().find((item) => item.budgetLineId === lineId);
    // Typing back to the saved percent (with nothing to explain) is no edit at all.
    if (line && draftBps(draft) === line.percentBps && draft.note.trim() === '') next.delete(lineId);
    else next.set(lineId, draft);
    this.drafts.set(next);
    if (this.lineProblems().has(lineId)) {
      const problems = new Map(this.lineProblems());
      problems.delete(lineId);
      this.lineProblems.set(problems);
    }
  }

  private clearProblems(): void {
    this.saveError.set(null);
    this.lineProblems.set(new Map());
    this.formProblems.set([]);
  }
}
