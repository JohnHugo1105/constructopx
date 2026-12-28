import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { formatMoney } from '../../shared/presentation/money';
import { RetryLine } from '../../shared/ui/retry-line/retry-line';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { SubcontractsApi } from './subcontracts-api';

const ROWS_SHOWN = 4;

/** Certified work the company still has to pay for, the largest amount first. Paying is done and recorded on the subcontract. */
@Component({
  selector: 'app-payable-digest',
  imports: [RouterLink, RetryLine, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="payable-title">
      <div class="panel__head">
        <h2 class="panel__title" id="payable-title">To pay out</h2>
        <a class="text-link" routerLink="/subcontracts" [queryParams]="{ toPay: 1 }"
          >Subcontracts</a
        >
      </div>
      @if (resource.isLoading()) {
        <div class="panel__body">
          <app-skeleton [lines]="3" label="Loading what is to be paid" />
        </div>
      } @else if (resource.error()) {
        <div class="panel__body"><app-retry-line (retry)="resource.reload()" /></div>
      } @else {
        <ul class="rows">
          @for (row of rows(); track row.id) {
            <li>
              <a class="list-row list-row--plain" [routerLink]="['/subcontracts', row.id]">
                <span class="list-row__text">
                  <span class="list-row__title">{{ row.name }}</span>
                  <span class="list-row__sub">{{ row.about }}</span>
                </span>
                <b class="list-row__end">{{ row.amount }}</b>
              </a>
            </li>
          } @empty {
            <li class="panel__body text-muted">No certified claim is waiting to be paid.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class PayableDigest {
  private readonly api = inject(SubcontractsApi);
  private readonly session = inject(SessionState);

  protected readonly resource = rxResource({
    stream: () =>
      this.api.list({
        projectId: '',
        status: '',
        toPay: true,
        search: '',
        page: 1,
        pageSize: ROWS_SHOWN,
      }),
  });

  protected readonly rows = computed(() =>
    (this.resource.hasValue() ? this.resource.value().items : []).map((item) => ({
      id: item.id,
      name: item.subcontractorName,
      about: `${item.number}, ${item.projectName}`,
      amount: formatMoney(item.outstandingMinor, this.session.currencyCode()),
    })),
  );
}
