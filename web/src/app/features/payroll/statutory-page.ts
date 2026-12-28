import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  effect,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError, asApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { formatDate } from '../../shared/presentation/business-time';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { StatutoryApi } from './statutory-api';
import { BASIS_LABEL, METHOD_LABEL } from './statutory-rules';
import { StatutoryScheduleListItem, StatutoryStatus } from './statutory.models';

/**
 * The contribution and tax tables (`/payroll/statutory`): first whether each agency is worked out for you, then the tables
 * themselves. People who see payroll read them; accountants and administrators add, change and retire them. Retired tables are
 * one link away.
 */
@Component({
  selector: 'app-statutory-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    ApiErrorAlert,
    Button,
    EmptyState,
    Icon,
    Skeleton,
    StatusChip,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Contribution and tax tables"
      backLabel="Payroll"
      [backLink]="['/payroll']"
      description="Payroll works out SSS, PhilHealth, Pag-IBIG and withholding tax from these tables. Enter them from the official schedules."
    >
      @if (canManage() && rows().length > 0) {
        <a appButton variant="primary" routerLink="/payroll/statutory/new">
          <app-icon name="plus" [size]="18" />
          Add a table
        </a>
      }
    </app-page-header>

    <div class="stack">
      @if (error(); as problem) {
        <app-api-error-alert
          [error]="problem"
          [allowRetry]="true"
          reloadLabel="Try again"
          (reload)="load()"
        />
      }

      @if (loading() && !status()) {
        <app-skeleton variant="card" [lines]="4" label="Loading tables" />
      } @else if (status(); as current) {
        <div class="split">
          <section class="panel split__lead" aria-labelledby="status-heading">
            <div class="panel__head">
              <h2 id="status-heading" class="panel__title">What payroll works out</h2>
            </div>
            <ul class="rows">
              @for (agency of current.agencies; track agency.agency) {
                <li class="list-row list-row--plain list-row--still agency">
                  <span class="list-row__text">
                    <span class="list-row__title">{{ agency.label }}</span>
                    <span class="list-row__sub">{{
                      agency.state === 'Available'
                        ? agency.message
                        : 'Entered by hand as a deduction until a table is set up.'
                    }}</span>
                  </span>
                  <span class="list-row__tag">
                    <app-status-chip
                      [label]="agency.state === 'Available' ? 'Worked out' : 'Needs setup'"
                      [tone]="agency.state === 'Available' ? 'success' : 'neutral'"
                      [icon]="agency.state === 'Available' ? 'check-circle' : 'minus-circle'"
                    />
                  </span>
                </li>
              }
            </ul>
          </section>

          <div class="stack">
            @if (rows().length === 0) {
              <app-empty-state
                icon="payroll"
                [title]="retired() ? 'No tables yet' : 'No tables in use'"
                [message]="
                  canManage()
                    ? 'Add a table from the official schedule, with the date it takes effect. Until then payroll asks for these amounts by hand.'
                    : 'An accountant adds these tables. Until then, enter contributions and tax as deductions.'
                "
              >
                @if (canManage()) {
                  <a appButton variant="primary" routerLink="/payroll/statutory/new">
                    <app-icon name="plus" [size]="18" />
                    Add a table
                  </a>
                }
              </app-empty-state>
              <p>
                <ng-container [ngTemplateOutlet]="retiredLink" />
              </p>
            } @else {
              <section class="panel" aria-labelledby="tables-heading">
                <div class="panel__head">
                  <h2 id="tables-heading" class="panel__title">Tables</h2>
                  <ng-container [ngTemplateOutlet]="retiredLink" />
                </div>
                <ul class="rows">
                  @for (row of rows(); track row.id) {
                    <li>
                      <a
                        class="list-row list-row--plain"
                        [routerLink]="['/payroll/statutory', row.id]"
                      >
                        <span class="list-row__text">
                          <span class="list-row__title">{{ row.agency }}</span>
                          <span class="list-row__sub">{{ row.name }}</span>
                          <span class="list-row__sub">{{ row.detail }}</span>
                        </span>
                        <span class="list-row__tag">
                          @if (row.chip; as chip) {
                            <app-status-chip
                              [label]="chip.label"
                              [tone]="chip.tone"
                              [icon]="chip.icon"
                            />
                          }
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }
          </div>
        </div>

        <ng-template #retiredLink>
          <a
            class="text-link"
            [routerLink]="[]"
            [queryParams]="{ retired: retired() ? null : '1' }"
          >
            {{ retired() ? 'Hide retired tables' : 'Show retired tables' }}
          </a>
        </ng-template>
      }
    </div>
  `,
  styles: `
    // In the narrow column beside the tables the state goes under the words, as on a phone.
    .agency {
      grid-template-columns: minmax(0, 1fr);
    }

    .agency .list-row__tag {
      grid-row: 2;
      grid-column: 1;
      justify-self: start;
      margin-top: 2px;
    }

    .list-row__sub {
      overflow-wrap: anywhere;
    }
  `,
})
export class StatutoryPage {
  /** `?retired=1` shows retired tables too (bound from the route). */
  readonly retiredParam = input<string | undefined>(undefined, { alias: 'retired' });

  private readonly api = inject(StatutoryApi);
  private readonly session = inject(SessionState);

  protected readonly canManage = this.session.permit(Permission.statutoryManage);
  protected readonly retired = computed(() => this.retiredParam() === '1');

  protected readonly status = signal<StatutoryStatus | null>(null);
  protected readonly items = signal<readonly StatutoryScheduleListItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<ApiError | null>(null);

  protected readonly rows = computed(() =>
    this.items().map((item) => ({
      id: item.id,
      agency: item.agencyLabel,
      name: item.name,
      detail: `From ${formatDate(item.effectiveFrom)}, ${METHOD_LABEL[item.method].toLowerCase()}, ${BASIS_LABEL[item.periodBasis].toLowerCase()}`,
      chip:
        item.status === 'Retired'
          ? { label: 'Retired', tone: 'neutral' as const, icon: 'archive' as const }
          : item.inForce
            ? { label: 'In force', tone: 'success' as const, icon: 'check-circle' as const }
            : null,
    })),
  );

  constructor() {
    effect(() => {
      const retired = this.retired();
      untracked(() => void this.load(retired));
    });
  }

  async load(retired = this.retired()): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [status, page] = await Promise.all([
        firstValueFrom(this.api.status()),
        firstValueFrom(this.api.list(retired)),
      ]);
      this.status.set(status);
      this.items.set(page.items);
    } catch (failure) {
      this.error.set(asApiError(failure));
    } finally {
      this.loading.set(false);
    }
  }
}
