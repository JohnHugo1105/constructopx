import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { OrderListState } from './order-list-state';
import { OrderRows } from './order-rows';
import { PurchasingApi } from './purchasing-api';
import { STATUS_FILTERS } from './purchasing-presentation';

/**
 * The purchase orders list: search, status chips and a project filter, a table on wide screens and cards on phones, paged by the
 * server. People who may draft orders get the one next step, "New purchase order".
 */
@Component({
  selector: 'app-purchasing-page',
  imports: [
    RouterLink,
    PageHeader,
    SearchBox,
    Button,
    Icon,
    OrderRows,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
  ],
  providers: [OrderListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchasing-page.html',
  styleUrl: './purchasing-page.scss',
})
export class PurchasingPage {
  protected readonly state = inject(OrderListState);
  private readonly session = inject(SessionState);
  private readonly api = inject(PurchasingApi);

  protected readonly canManage = this.session.permit(Permission.purchasingManage);
  protected readonly filters = STATUS_FILTERS;
  protected readonly currency = this.session.currencyCode;

  private readonly projects = toSignal(
    this.api.projectLookup(true).pipe(catchError(() => of([]))),
    { initialValue: [] },
  );

  /** Every project, archived ones too: an order of a project that was archived afterwards is still listed. */
  protected readonly projectOptions = computed(() => this.projects());

  /** Nothing to filter yet: only the one next step shows, not a search box and chips for a list that does not exist. */
  protected readonly bare = computed(
    () =>
      !this.state.loadingFirst() &&
      this.state.items().length === 0 &&
      !this.state.query.isFiltered() &&
      this.state.error() === null,
  );

  protected readonly orders = this.state.items;

  protected projectChanged(event: Event): void {
    this.state.query.set({ project: (event.target as HTMLSelectElement).value });
  }
}
