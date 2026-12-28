import { DestroyRef, Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, forkJoin, switchMap, timer } from 'rxjs';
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
} from './progress-draft';
import { ProgressApi } from './progress-api';
import { injectProgressView } from './progress-view';
import {
  EarnedValue,
  PreviewProgressRequest,
  Progress,
  ProgressDivision,
  ProgressLine,
} from './progress.models';

/** How long a figure rests before the server is asked what it does to the finish, so dragging a slider asks once. */
const TRIAL_WAIT_MS = 250;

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

interface EditedLine extends LineDraft {
  readonly original: ProgressLine;
  readonly division: string;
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

  private readonly displayed = computed(() => {
    const states = new Map<string, DivisionLines>();
    const loadedIds = new Set<string>();
    for (const division of this.report()?.divisions ?? []) {
      const current = this.loadedLinesOf(division) ?? { lines: [], loading: false, error: null };
      for (const line of current.lines) loadedIds.add(line.budgetLineId);
      states.set(divisionKey(division), current);
    }
    const retained = new Map<string, ProgressLine[]>();
    for (const edit of this.drafts().values()) {
      if (loadedIds.has(edit.original.budgetLineId) || !states.has(edit.division)) continue;
      const lines = retained.get(edit.division) ?? [];
      lines.push(edit.original);
      retained.set(edit.division, lines);
    }
    for (const [key, lines] of retained) {
      const current = states.get(key)!;
      states.set(key, { ...current, lines: [...current.lines, ...lines] });
    }
    return states;
  });

  linesOf(division: ProgressDivision): DivisionLines | undefined {
    return this.displayed().get(divisionKey(division));
  }

  loadedCount(division: ProgressDivision): number {
    return this.loadedLinesOf(division)?.lines.length ?? 0;
  }

  hasEditsIn(division: ProgressDivision): boolean {
    const key = divisionKey(division);
    return [...this.drafts().values()].some((edit) => edit.division === key);
  }

  private loadedLinesOf(division: ProgressDivision): DivisionLines | undefined {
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

  private readonly drafts = linkedSignal<string | null, ReadonlyMap<string, EditedLine>>({
    source: this.context.projectId,
    computation: () => new Map(),
  });

  private readonly changedLines = computed(() => [...this.drafts().values()]
    .filter((edit) => isChanged(edit.original, edit))
    .map((edit) => edit.original));
  readonly changedCount = computed(() => this.changedLines().length);

  /** The date the progress is true on; today until the person picks another. */
  private readonly pickedDate = signal<string | null>(null);
  readonly today = computed(() => todayIn(this.session.timeZoneId()));
  readonly asOfDate = computed(() => this.pickedDate() ?? this.today());

  // ---- What the changes would do to the finish --------------------------------------------------------------------------------

  /** The changed percentages as they would be saved, judged today like the report; null while there is nothing valid to try. */
  private readonly trial = computed<PreviewProgressRequest | null>(
    () => {
      const request = buildRequest(this.changedLines(), this.drafts(), this.today(), '');
      return request ? { asOfDate: request.asOfDate, lines: request.lines } : null;
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly trialResource = rxResource({
    params: () => {
      const projectId = this.context.projectId();
      const trial = this.trial();
      return projectId && trial ? { projectId, trial } : undefined;
    },
    stream: ({ params }) =>
      timer(TRIAL_WAIT_MS).pipe(switchMap(() => this.api.preview(params.projectId, params.trial))),
  });
  /**
   * The figures with the unsaved changes, worked out by the server like the saved ones. The last answer stays while the next is awaited,
   * and goes when that one fails: it was about other changes.
   */
  readonly tried = linkedSignal<
    {
      readonly trying: boolean;
      readonly failed: boolean;
      readonly value: EarnedValue | undefined;
    },
    EarnedValue | null
  >({
    source: () => ({
      trying: this.trial() !== null,
      failed: this.trialResource.error() !== undefined,
      value: this.trialResource.hasValue() ? this.trialResource.value() : undefined,
    }),
    computation: ({ trying, failed, value }, previous) =>
      trying && !failed ? (value ?? previous?.value ?? null) : null,
  }).asReadonly();
  readonly trying = computed(() => this.trial() !== null && this.trialResource.isLoading());
  readonly tryFailed = computed(
    () => this.trial() !== null && this.trialResource.error() !== undefined,
  );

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
    this.update(line, { text, note: this.draftOf(line.budgetLineId)?.note ?? '' });
  }

  setNote(line: ProgressLine, note: string): void {
    const draft = this.draftOf(line.budgetLineId);
    if (draft) this.update(line, { text: draft.text, note });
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
    const request = buildRequest(this.changedLines(), drafts, this.asOfDate(), this.requestId.current);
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

  private update(line: ProgressLine, draft: LineDraft): void {
    const lineId = line.budgetLineId;
    const next = new Map(this.drafts());
    const existing = next.get(lineId);
    const original = existing?.original ?? line;
    const division = this.report()?.divisions.find((item) =>
      this.loadedLinesOf(item)?.lines.some((loaded) => loaded.budgetLineId === lineId),
    );
    const key = division ? divisionKey(division) : existing?.division;
    if (!key) return;
    // Refreshes may update the display; the save still uses the percentage the person first edited.
    if (draftBps(draft) === original.percentBps && draft.note.trim() === '') next.delete(lineId);
    else next.set(lineId, { ...draft, original, division: key });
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
