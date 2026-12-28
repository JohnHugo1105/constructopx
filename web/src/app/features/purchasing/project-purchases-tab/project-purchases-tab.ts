import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { asApiError } from '../../../core/api/api-error';
import { DEFAULT_PAGE_SIZE, PagedResult } from '../../../core/api/paged-result';
import { Permission } from '../../../core/session/permissions';
import { SessionState } from '../../../core/session/session-state';
import { ApiErrorAlert } from '../../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../../shared/ui/button/button';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { Icon } from '../../../shared/ui/icon/icon';
import { Pager } from '../../../shared/ui/pager/pager';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton';
import { ProjectContext } from '../../projects/project-context';
import { OrderRows } from '../order-rows';
import { PurchasingApi } from '../purchasing-api';
import { PurchaseOrderListItem } from '../purchasing.models';

/**
 * A project's orders, newest first, each linking to the order. People who may draft orders get
 * "New purchase order" with this project already chosen; an archived project is read-only and says so.
 */
@Component({
  selector: 'app-project-purchases-tab',
  imports: [RouterLink, ApiErrorAlert, Button, EmptyState, Icon, OrderRows, Pager, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      @if (error(); as problem) {
        <app-api-error-alert [error]="problem" [allowRetry]="true" reloadLabel="Try again" (reload)="resource.reload()" />
      }

      @if (loadingFirst()) {
        <app-skeleton variant="card" [lines]="3" label="Loading purchase orders" />
      } @else if (orders().length > 0) {
        <section class="panel" aria-labelledby="orders-heading">
          <div class="panel__head">
            <div>
              <h2 id="orders-heading" class="panel__title">Purchase orders</h2>
              @if (total() > 1) {
                <p class="text-muted">{{ total() }} orders, newest first</p>
              }
            </div>
            @if (canDraft()) {
              <a appButton variant="primary" routerLink="/purchasing/orders/new" [queryParams]="{ project: projectId() }">
                <app-icon name="plus" [size]="18" />
                New purchase order
              </a>
            }
          </div>
          <app-order-rows [orders]="orders()" [showProject]="false" [attr.aria-busy]="resource.isLoading()" />
        </section>
        <app-pager [page]="page()" [pageSize]="pageSize" [total]="total()" noun="orders" (pageChange)="page.set($event)" />
      } @else if (!error()) {
        <app-empty-state icon="cart" title="No purchase orders for this project" [message]="emptyMessage()">
          @if (canDraft()) {
            <a appButton variant="primary" routerLink="/purchasing/orders/new" [queryParams]="{ project: projectId() }">
              <app-icon name="plus" [size]="18" />
              New purchase order
            </a>
          }
        </app-empty-state>
      }
    </div>
  `,
})
export class ProjectPurchasesTab {
  private readonly context = inject(ProjectContext);
  private readonly session = inject(SessionState);
  private readonly api = inject(PurchasingApi);

  protected readonly pageSize = DEFAULT_PAGE_SIZE;
  protected readonly page = signal(1);
  protected readonly projectId = this.context.projectId;

  protected readonly canDraft = computed(
    () => this.session.can(Permission.purchasingManage) && !this.context.isArchived(),
  );

  protected readonly resource = rxResource({
    params: () => {
      const projectId = this.context.projectId();
      return projectId ? { projectId, page: this.page() } : undefined;
    },
    stream: ({ params }) =>
      this.api.listOrders({ projectId: params.projectId, supplierId: '', status: '', search: '', page: params.page, pageSize: DEFAULT_PAGE_SIZE }),
  });

  private readonly result = linkedSignal<PagedResult<PurchaseOrderListItem> | undefined, PagedResult<PurchaseOrderListItem> | undefined>({
    source: () => (this.resource.hasValue() ? this.resource.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  protected readonly total = computed(() => this.result()?.total ?? 0);
  protected readonly loadingFirst = computed(() => this.resource.isLoading() && this.result() === undefined);
  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly orders = computed(() => this.result()?.items ?? []);
  protected readonly emptyMessage = computed(() => {
    if (this.context.isArchived()) return 'None were raised before this project was archived.';
    return this.canDraft()
      ? 'Raise one to a supplier. Once it is approved, what the supplier has not billed yet counts in the forecast.'
      : 'Orders raised for this project appear here.';
  });
}
