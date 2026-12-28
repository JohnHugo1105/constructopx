import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { RetryLine } from '../../shared/ui/retry-line/retry-line';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { InventoryApi } from './inventory-api';
import { balanceLabel } from './inventory-presentation';

const ROWS_SHOWN = 4;

/** The first items of the stock list and where each one is, so a tool can be found without leaving the page. */
@Component({
  selector: 'app-stock-digest',
  imports: [RouterLink, RetryLine, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" aria-labelledby="stock-digest-title">
      <div class="panel__head">
        <h2 class="panel__title" id="stock-digest-title">In stock</h2>
        <a class="text-link" routerLink="/stock">{{ all() }}</a>
      </div>
      @if (resource.isLoading()) {
        <div class="panel__body"><app-skeleton [lines]="4" label="Loading the stock" /></div>
      } @else if (resource.error()) {
        <div class="panel__body"><app-retry-line (retry)="resource.reload()" /></div>
      } @else {
        <ul class="rows">
          @for (row of rows(); track row.id) {
            <li>
              <a class="list-row list-row--plain" [routerLink]="['/stock', row.id]">
                <span class="list-row__text">
                  <span class="list-row__title">{{ row.name }}</span>
                  <span class="list-row__sub">{{ row.where }}</span>
                </span>
              </a>
            </li>
          } @empty {
            <li class="panel__body text-muted">Nothing is in stock yet.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class StockDigest {
  private readonly api = inject(InventoryApi);

  protected readonly resource = rxResource({
    stream: () =>
      this.api.list({
        search: '',
        category: '',
        status: 'Active',
        projectId: '',
        inWarehouse: false,
        page: 1,
        pageSize: ROWS_SHOWN,
      }),
  });

  protected readonly all = computed(() => {
    const total = this.resource.hasValue() ? this.resource.value().total : 0;
    return total > ROWS_SHOWN ? `All ${total} items` : 'All items';
  });
  protected readonly rows = computed(() =>
    (this.resource.hasValue() ? this.resource.value().items : []).map((item) => ({
      id: item.id,
      name: item.description,
      where: item.balances.map(balanceLabel).join(', ') || 'None left',
    })),
  );
}
