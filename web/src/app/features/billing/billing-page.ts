import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { asApiError } from '../../core/api/api-error';
import { DEFAULT_PAGE_SIZE } from '../../core/api/paged-result';
import { SessionState } from '../../core/session/session-state';
import { injectListQuery } from '../../shared/list-query/list-query';
import { formatMoney } from '../../shared/presentation/money';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { latestValue } from '../costing/resource-helpers';
import { BillingApi } from './billing-api';
import { Receivables } from './billing.models';
import { owedSentence, receivablesRuler } from './receivables-ruler';

/**
 * What clients still owe, company-wide: the totals, then one row per project with money to collect or retention held, overdue
 * first. A row's one action opens the project's billing, where bills are prepared and payments recorded. Every figure is the
 * server's.
 */
@Component({
  selector: 'app-billing-page',
  imports: [
    RouterLink,
    PageHeader,
    ApiErrorAlert,
    Button,
    EmptyState,
    Pager,
    Ruler,
    Skeleton,
    StatusChip,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Client bills" />

    @if (error(); as problem) {
      <app-api-error-alert
        [error]="problem"
        [allowRetry]="true"
        reloadLabel="Try again"
        (reload)="load()"
      />
    }

    @if (loading()) {
      <app-skeleton variant="card" [lines]="3" label="Loading what clients owe" />
    } @else if (view(); as info) {
      @if (info.rows.length === 0) {
        <app-empty-state
          title="Nothing to collect"
          message="Every issued bill is paid and no retention is held. Bills are prepared in each project, under Money, Client bills."
          icon="receipt"
        >
          <a appButton routerLink="/projects">Open projects</a>
        </app-empty-state>
      } @else {
        <div class="stack">
          <section class="panel" aria-labelledby="owed-title">
            <div class="panel__head">
              <h2 class="panel__title" id="owed-title">{{ info.title }}</h2>
            </div>
            <div class="panel__body">
              <app-ruler
                [label]="info.ruler.label"
                [parts]="info.ruler.parts"
                [max]="info.ruler.max"
              />
            </div>
          </section>

          <section class="panel" aria-labelledby="by-project-title">
            <div class="panel__head">
              <h2 class="panel__title" id="by-project-title">By project</h2>
            </div>
            <ul class="rows">
              @for (row of info.rows; track row.id) {
                <li>
                  <a class="list-row list-row--plain" [routerLink]="row.link">
                    <span class="list-row__text">
                      <span class="list-row__title">{{ row.name }}</span>
                      <span class="list-row__sub">{{ row.about }}</span>
                    </span>
                    <span class="list-row__tag">
                      <b>{{ row.outstanding }}</b>
                      @if (row.overdue) {
                        <app-status-chip [label]="row.overdue" tone="danger" icon="clock" />
                      }
                    </span>
                    <span class="list-row__act">Open bills</span>
                  </a>
                </li>
              }
            </ul>
          </section>
          <app-pager
            [page]="page()"
            [pageSize]="info.pageSize"
            [total]="info.total"
            noun="projects"
            (pageChange)="query.setPage($event)"
          />
        </div>
      }
    }
  `,
})
export class BillingPage {
  private readonly api = inject(BillingApi);
  private readonly session = inject(SessionState);

  /** The page lives in the address (`?page=2`), like every other list. */
  protected readonly query = injectListQuery({});
  protected readonly page = computed(() => this.query.values().page);

  private readonly resource = rxResource({
    params: () => this.page(),
    stream: ({ params }) => this.api.receivables(params, DEFAULT_PAGE_SIZE),
  });
  protected readonly receivables = latestValue<Receivables>(this.resource);
  protected readonly loading = computed(
    () => this.resource.isLoading() && this.receivables() === undefined,
  );
  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });

  protected readonly view = computed(() => {
    const data = this.receivables();
    if (!data) return null;
    const currency = this.session.currencyCode();
    const money = (minor: number): string => formatMoney(minor, currency);
    return {
      title: owedSentence(data, currency),
      ruler: receivablesRuler(data, currency),
      rows: data.rows.items.map((row) => ({
        id: row.projectId,
        name: row.projectName,
        link: ['/projects', row.projectId, 'billing'],
        about:
          row.retentionHeldMinor > 0
            ? `${money(row.retentionHeldMinor)} more is kept as retention`
            : 'No retention kept',
        outstanding: money(row.outstandingMinor),
        overdue:
          row.overdueMinor === 0
            ? ''
            : row.overdueMinor === row.outstandingMinor
              ? 'Late'
              : `${money(row.overdueMinor)} late`,
      })),
      total: data.rows.total,
      pageSize: data.rows.pageSize,
    };
  });

  protected load(): void {
    this.resource.reload();
  }
}
