import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ApiError, asApiError } from '../../core/api/api-error';
import { ToastService } from '../../core/notifications/toast-service';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { injectListQuery, listField } from '../../shared/list-query/list-query';
import {
  formatDate,
  formatDateWithWeekday,
  todayIn,
} from '../../shared/presentation/business-time';
import { Alert } from '../../shared/ui/alert/alert';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { latestValue } from '../costing/resource-helpers';
import { NeedsActionApi } from '../needs-action/needs-action-api';
import { dayChart } from './day-scale';
import { DayTrack } from './day-track';
import { TimeClockApi } from './timeclock-api';
import { AddScanDialog, ImportScansDialog, RemoveScanDialog } from './timeclock-dialogs';
import {
  EXCEPTION_CHIPS,
  clockTime,
  directionWords,
  exceptionWords,
  hoursLine,
  hoursText,
  scanLine,
  workers,
} from './timeclock-presentation';
import {
  ConfirmResult,
  ConfirmRow,
  PunchDirection,
  TimeClockDayList,
  TimeClockDayRow,
  TimeClockPunch,
} from './timeclock.models';

/**
 * Reviewing the time clock (`/time-clock`, timeclock.review): a project and a day, by default the ones that have waited longest, with every
 * worker's day drawn on one scale of hours. The days that need a look (a missing scan, overtime to approve) come first and are open; the rest are
 * one tap away. Confirming records the attendance; nothing is confirmed by itself, and confirming every complete day is the one primary action.
 * Hours only: pay is never shown here.
 */
@Component({
  selector: 'app-time-clock-review-page',
  imports: [
    RouterLink,
    PageHeader,
    Alert,
    ApiErrorAlert,
    Button,
    DayTrack,
    EmptyState,
    Pager,
    Skeleton,
    StatusChip,
    AddScanDialog,
    RemoveScanDialog,
    ImportScansDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Time clock">
      @if (canManage()) {
        <a appButton routerLink="/time-clock/badges">Badges</a>
      }
      @if (canManage() && day()) {
        <button appButton type="button" (click)="importing.set(true)">Import a file</button>
      }
    </app-page-header>

    <div class="stack stack--flow">
      <div class="review-bar">
        <label class="field">
          <span class="field__label">Project</span>
          <select class="input" (change)="chooseProject($event)">
            @if (!shownProject()) {
              <option value="" selected>Choose a project</option>
            }
            @for (project of projects(); track project.id) {
              <option [value]="project.id" [selected]="project.id === shownProject()">
                {{ project.name }}
              </option>
            }
          </select>
        </label>
        @if (shownProject()) {
          <label class="field">
            <span class="field__label">Day</span>
            <input
              class="input"
              type="date"
              [max]="today()"
              [value]="day()?.workDate ?? date() ?? ''"
              (change)="chooseDate($event)"
            />
          </label>
        }
      </div>

      @if (looking() || (loading() && !day() && !loadError())) {
        <app-skeleton variant="card" [lines]="4" label="Loading the day" />
      } @else if (!shownProject()) {
        @if (lookError(); as problem) {
          <app-api-error-alert
            [error]="problem"
            [allowRetry]="true"
            reloadLabel="Try again"
            (reload)="lookAgain()"
          />
        } @else {
          <app-empty-state
            icon="clock"
            title="No scans wait for review"
            message="Choose a project above to look at the scans of its crew a day at a time."
          />
        }
      } @else if (loadError(); as problem) {
        <app-api-error-alert
          [error]="problem"
          [allowRetry]="true"
          reloadLabel="Try again"
          (reload)="reload()"
        />
      } @else if (day(); as list) {
        @if (list.projectArchived) {
          <app-alert tone="warning" title="This project is archived"
            >Its scans can be read but not confirmed. Restore the project first.</app-alert
          >
        }
        @if (waitingElsewhere(); as earliest) {
          <app-alert tone="info" [title]="waitingTitle()">
            <div alertActions>
              <button appButton type="button" (click)="goTo(earliest)">
                Go to {{ formatDate(earliest) }}
              </button>
            </div>
          </app-alert>
        }
        @if (actionError(); as problem) {
          <app-api-error-alert [error]="problem" reloadLabel="Reload the day" (reload)="reload()" />
        }
        @if (skipped().length > 0) {
          <app-alert tone="warning" title="Some workers weren't confirmed">
            @for (item of skipped(); track item.workerId) {
              <span class="review-skip"
                >{{ item.workerName || 'A worker' }}: {{ item.reason }}</span
              >
            }
          </app-alert>
        }

        @if (list.items.length === 0) {
          <app-empty-state
            icon="clock"
            [title]="'No scans on ' + formatDate(list.workDate)"
            message="Scans appear here as the crew scans in and out at the time clock."
          />
        } @else {
          <section class="panel" aria-labelledby="day-heading">
            <div class="panel__head">
              <h2 id="day-heading" class="panel__title">{{ weekday(list.workDate) }}</h2>
              <span class="text-muted">{{ workers(list.total) }}</span>
            </div>
            <ul class="rows">
              @for (item of chart().bars; track item.row.workerId) {
                @let row = item.row;
                <li class="review-row" [class.review-row--done]="row.alreadyRecorded">
                  <details class="list-fold" [open]="needsLook(row)">
                    <summary class="list-row list-row--plain line">
                      <span class="review-row__name">{{ row.workerName }}</span>
                      <app-day-track class="line__track" [bar]="item.bar" />
                      <span class="line__end">
                        @if (row.alreadyRecorded) {
                          <app-status-chip label="Already recorded" tone="neutral" icon="check" />
                        }
                        @for (flag of row.exceptions; track flag) {
                          <app-status-chip
                            [label]="chips[flag].label"
                            [tone]="chips[flag].tone"
                            [icon]="chips[flag].icon"
                          />
                        }
                        @if (suggested(row) === null) {
                          <b>{{ hoursText(row.regularHours + row.proposedOvertimeHours) }}</b>
                        }
                      </span>
                    </summary>
                    <div class="list-fold__body">
                      @if (!row.alreadyRecorded) {
                        @for (flag of row.exceptions; track flag) {
                          <p class="review-row__problem">{{ exceptionWords(row, flag) }}</p>
                        }
                      }
                      @if (suggested(row) === null) {
                        <p>
                          @if (scanLine(row)) {
                            <span>{{ scanLine(row) }}: </span>
                          }
                          <span class="review-row__hours">{{ hoursLine(row) }}</span>
                        </p>
                      }
                      @if ((row.regularRecordedElsewhereHours ?? 0) > 0 && !row.alreadyRecorded) {
                        <p class="text-muted">
                          {{ row.regularRecordedElsewhereHours }} regular
                          {{
                            (row.regularRecordedElsewhereHours ?? 0) === 1 ? 'hour is' : 'hours are'
                          }}
                          already recorded on other projects that day.
                        </p>
                      }
                      @if (row.proposedOvertimeHours > 0 && !row.alreadyRecorded) {
                        <label class="choice review-overtime">
                          <input
                            type="checkbox"
                            [checked]="approved()[row.workerId] === true"
                            (change)="approve(row.workerId, $event)"
                          />
                          <span class="choice__text">
                            <span class="choice__label"
                              >Approve {{ hoursText(row.proposedOvertimeHours) }} overtime</span
                            >
                            <span class="choice__hint"
                              >Overtime is recorded only when you approve it.</span
                            >
                          </span>
                        </label>
                      }
                      @if (!row.alreadyRecorded && !list.projectArchived) {
                        <div class="review-row__actions">
                          <button appButton type="button" (click)="adding.set(row)">
                            {{ addLabel(row) }}
                          </button>
                          @if (row.canConfirm) {
                            <button
                              appButton
                              type="button"
                              [busy]="confirming() === row.workerId"
                              (click)="confirmRow(row)"
                            >
                              Confirm {{ row.workerName }}
                            </button>
                          }
                        </div>
                      }
                      <ul class="review-scans" [attr.aria-label]="'Scans of ' + row.workerName">
                        @for (punch of row.punches; track punch.id) {
                          <li>
                            <span>
                              {{ directionWords(punch.direction) }} {{ clockTime(punch.localTime) }}
                              <span class="text-muted">{{ source(punch) }}</span>
                            </span>
                            @if (!row.alreadyRecorded && !list.projectArchived) {
                              <button
                                type="button"
                                class="text-link"
                                [attr.aria-label]="
                                  'Remove the ' +
                                  directionWords(punch.direction).toLowerCase() +
                                  ' scan at ' +
                                  clockTime(punch.localTime)
                                "
                                (click)="removing.set({ punch, name: row.workerName })"
                              >
                                Remove
                              </button>
                            }
                          </li>
                        }
                      </ul>
                    </div>
                  </details>
                </li>
              }
            </ul>
            <div class="line line--scale" aria-hidden="true">
              <app-day-track class="line__track" [labels]="chart().labels" />
            </div>
            @if (cleanCount() > 0 && !list.projectArchived) {
              <p class="rows__note">
                Confirming records these hours as attendance, and they count towards payroll.
              </p>
            }
          </section>

          @if (list.total > list.pageSize) {
            <app-pager
              [page]="list.page"
              [pageSize]="list.pageSize"
              [total]="list.total"
              noun="workers"
              (pageChange)="goToPage($event)"
            />
          }

          @if (cleanCount() > 0 && !list.projectArchived) {
            <div class="action-bar">
              <button
                appButton
                variant="primary"
                type="button"
                [busy]="confirming() === 'all'"
                (click)="confirmAll()"
              >
                Confirm {{ workers(cleanCount()) }}
              </button>
            </div>
          }
        }
      }
    </div>

    @if (adding(); as row) {
      <app-add-scan-dialog
        [projectId]="shownProject()!"
        [workerId]="row.workerId"
        [workerName]="row.workerName"
        [workDate]="day()!.workDate"
        [suggested]="suggested(row)"
        (added)="changed('Scan added.', 'adding')"
        (dismissed)="adding.set(null)"
        (reloaded)="adding.set(null); reload()"
      />
    }
    @if (removing(); as target) {
      <app-remove-scan-dialog
        [punch]="target.punch"
        [workerName]="target.name"
        (removed)="changed('Scan removed.', 'removing')"
        (dismissed)="removing.set(null)"
        (reloaded)="removing.set(null); reload()"
      />
    }
    @if (importing() && day(); as list) {
      <app-import-scans-dialog
        [projectId]="list.projectId"
        [projectName]="list.projectName"
        (finished)="importing.set(false); reload()"
        (dismissed)="importing.set(false)"
        (reloaded)="importing.set(false); reload()"
      />
    }
  `,
  styles: `
    .review-bar {
      display: grid;
      gap: var(--space-3);
    }

    // A person's day: the name and the hours on one line and the bar under them on a phone, side by side on a wide screen.
    .line {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px 12px;
      align-items: center;
      padding: 10px 42px 12px 14px;
    }

    .review-row__name {
      font-size: var(--text-md);
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .line__end {
      grid-row: 1;
      grid-column: 2;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 4px 10px;
    }

    .line__track {
      grid-row: 2;
      grid-column: 1 / -1;
    }

    .line--scale {
      padding-top: 8px;
      padding-bottom: 6px;
      border-top: 1px solid var(--color-border);
    }

    .review-row--done {
      color: var(--color-text-muted);
    }

    .review-row__problem {
      font-weight: 600;
      text-wrap: pretty;
    }

    .review-row__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .review-scans {
      margin: 0;
      padding: 0;
      list-style: none;

      li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 0 var(--space-3);
        min-height: var(--touch-target);
        border-top: 1px solid var(--color-border);
      }
    }

    .review-skip {
      display: block;
    }

    @media (min-width: 40rem) {
      .review-bar {
        grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      }
    }

    @media (min-width: 48rem) {
      .line {
        grid-template-columns: 168px minmax(0, 1fr) 184px;
        gap: 16px;
        padding: 11px 52px 11px 20px;
      }

      .line__track {
        grid-row: 1;
        grid-column: 2;
      }

      .line__end {
        grid-column: 3;
      }
    }
  `,
})
export class TimeClockReviewPage {
  /** From the address: `/time-clock/<project>` or `?projectId=`. */
  readonly projectId = input<string | undefined>(undefined);

  /** The day and the page live in the address (`?date=2026-11-03&page=2`), like every other list. */
  protected readonly query = injectListQuery({ date: listField.date() });
  protected readonly date = computed(() => this.query.values().date || null);
  protected readonly page = computed(() => this.query.values().page);

  private readonly api = inject(TimeClockApi);
  private readonly needsAction = inject(NeedsActionApi);
  private readonly router = inject(Router);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);

  protected readonly chips = EXCEPTION_CHIPS;
  protected readonly formatDate = formatDate;
  protected readonly weekday = formatDateWithWeekday;
  protected readonly exceptionWords = exceptionWords;
  protected readonly clockTime = clockTime;
  protected readonly directionWords = directionWords;
  protected readonly hoursLine = hoursLine;
  protected readonly hoursText = hoursText;
  protected readonly scanLine = scanLine;
  protected readonly workers = workers;

  protected readonly canManage = this.session.permit(Permission.timeClockManage);
  protected readonly today = computed(() => todayIn(this.session.timeZoneId()));

  private readonly projectList = rxResource({ stream: () => this.api.projects() });
  protected readonly projects = computed(() =>
    this.projectList.hasValue() ? this.projectList.value() : [],
  );

  /** Without a project in the address: the one the waiting list names first, whose scans have waited longest. */
  private readonly waiting = rxResource({
    params: () => (this.projectId() ? undefined : true),
    stream: () =>
      this.needsAction
        .get()
        .pipe(
          map(
            (result) =>
              result.groups.find((group) => group.key === 'time-clock-to-review')?.rows[0]?.id ??
              null,
          ),
        ),
  });
  /** Which scans wait could not be read. A project can still be chosen by hand, but nobody is told that nothing waits. */
  protected readonly lookError = computed(() => {
    const failure = this.waiting.error() ?? this.projectList.error();
    return failure ? asApiError(failure) : null;
  });
  /** The page is still finding out which project to open. */
  protected readonly looking = computed(
    () => !this.projectId() && (this.waiting.isLoading() || this.projectList.isLoading()),
  );
  protected readonly shownProject = computed(() => {
    const waiting = this.waiting.hasValue() ? this.waiting.value() : null;
    const [only, ...others] = this.projects();
    return this.projectId() ?? waiting ?? (others.length === 0 ? only?.id : undefined);
  });

  private readonly dayResource = rxResource({
    params: () => {
      if (this.looking()) return undefined;
      const projectId = this.shownProject();
      return projectId ? { projectId, date: this.date(), page: this.page() } : undefined;
    },
    stream: ({ params }) => this.api.days(params.projectId, params.date, params.page),
  });
  /** The day as last read; it stays (dimmed) while the next page or day loads. */
  protected readonly day = latestValue<TimeClockDayList>(this.dayResource);
  protected readonly loading = computed(() => this.dayResource.isLoading());
  protected readonly loadError = computed(() => {
    const failure = this.dayResource.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly actionError = signal<ApiError | null>(null);
  protected readonly skipped = signal<ConfirmResult['skipped']>([]);
  protected readonly approved = signal<Readonly<Record<string, boolean>>>({});
  protected readonly confirming = signal<string | null>(null);
  protected readonly adding = signal<TimeClockDayRow | null>(null);
  protected readonly removing = signal<{ punch: TimeClockPunch; name: string } | null>(null);
  protected readonly importing = signal(false);

  /** The day as bars, the ones to look at first and what is already recorded last. */
  protected readonly chart = computed(() => {
    const place = (row: TimeClockDayRow) => (row.alreadyRecorded ? 2 : this.needsLook(row) ? 0 : 1);
    return dayChart([...(this.day()?.items ?? [])].sort((a, b) => place(a) - place(b)));
  });

  /** The rows on the page that the confirm button takes: no exception, and any overtime approved. The server decides again when it confirms. */
  private readonly cleanRows = computed(() =>
    (this.day()?.items ?? []).filter(
      (row) =>
        row.canConfirm &&
        row.exceptions.length === 0 &&
        (row.proposedOvertimeHours === 0 || this.approved()[row.workerId] === true),
    ),
  );
  protected readonly cleanCount = computed(() => this.cleanRows().length);

  /** The earliest day still waiting, when it isn't the one shown. */
  protected readonly waitingElsewhere = computed(() => {
    const list = this.day();
    const earliest = list?.summary.earliestDate ?? null;
    return earliest && earliest !== list?.workDate ? earliest : null;
  });

  protected readonly waitingTitle = computed(() => {
    const summary = this.day()?.summary;
    if (!summary) return '';
    const days = summary.daysWaiting === 1 ? '1 day' : `${summary.daysWaiting} days`;
    return `Scans wait for review on ${days}, from ${formatDate(summary.earliestDate)}`;
  });

  constructor() {
    // A different project, day or page starts with nothing approved and nothing skipped.
    effect(() => {
      this.projectId();
      this.date();
      this.page();
      untracked(() => {
        this.approved.set({});
        this.skipped.set([]);
      });
    });
  }

  protected reload(): void {
    this.dayResource.reload();
  }

  protected lookAgain(): void {
    if (this.waiting.error()) this.waiting.reload();
    if (this.projectList.error()) this.projectList.reload();
  }

  protected chooseProject(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    if (id) void this.router.navigate(['/time-clock', id]);
  }

  protected chooseDate(event: Event): void {
    const date = (event.target as HTMLInputElement).value;
    if (date) this.goTo(date);
  }

  protected goTo(date: string): void {
    this.query.set({ date });
  }

  protected goToPage(page: number): void {
    this.query.setPage(page);
  }

  protected approve(workerId: string, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.approved.update((current) => ({ ...current, [workerId]: checked }));
  }

  /** Something stands in the way of confirming this day, or waits for a decision. */
  protected needsLook(row: TimeClockDayRow): boolean {
    return !row.alreadyRecorded && (row.exceptions.length > 0 || row.proposedOvertimeHours > 0);
  }

  protected addLabel(row: TimeClockDayRow): string {
    const missing = this.suggested(row);
    return missing ? `Add the ${directionWords(missing).toLowerCase()}` : 'Add a missing scan';
  }

  protected suggested(row: TimeClockDayRow): PunchDirection | null {
    if (row.exceptions.includes('MissingTimeOut')) return 'Out';
    if (row.exceptions.includes('MissingTimeIn')) return 'In';
    return null;
  }

  protected source(punch: TimeClockPunch): string {
    if (punch.source === 'Manual')
      return punch.reason ? `Added by a supervisor: ${punch.reason}` : 'Added by a supervisor';
    if (punch.source === 'Import') return 'From an imported file';
    return punch.deviceName ?? '';
  }

  protected async confirmRow(row: TimeClockDayRow): Promise<void> {
    await this.confirm(
      row.workerId,
      [
        {
          workerId: row.workerId,
          approveOvertime: this.approved()[row.workerId] === true,
          scanStamp: row.scanStamp,
        },
      ],
      false,
    );
  }

  /** Confirms exactly the clean rows on the screen, each with the stamp of the scans the person read, never rows they did not see. */
  protected async confirmAll(): Promise<void> {
    const rows = this.cleanRows().map((row) => ({
      workerId: row.workerId,
      approveOvertime: this.approved()[row.workerId] === true,
      scanStamp: row.scanStamp,
    }));
    await this.confirm('all', rows, false);
  }

  protected changed(message: string, dialog: 'adding' | 'removing'): void {
    if (dialog === 'adding') this.adding.set(null);
    else this.removing.set(null);
    this.toast.success(message);
    this.reload();
  }

  private async confirm(
    busy: string,
    rows: readonly ConfirmRow[],
    allClean: boolean,
  ): Promise<void> {
    const list = this.day();
    if (!list || this.confirming()) return;
    this.confirming.set(busy);
    this.actionError.set(null);
    this.skipped.set([]);
    try {
      const result = await firstValueFrom(
        this.api.confirm({ projectId: list.projectId, workDate: list.workDate, rows, allClean }),
      );
      if (result.confirmed.length > 0)
        this.toast.success(
          `Confirmed ${workers(result.confirmed.length)} for ${formatDate(list.workDate)}.`,
        );
      this.skipped.set(
        allClean
          ? result.skipped.filter((item) => item.reason !== 'Already recorded.')
          : result.skipped,
      );
      this.reload();
    } catch (failure) {
      this.actionError.set(asApiError(failure));
    } finally {
      this.confirming.set(null);
    }
  }
}
