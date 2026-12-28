import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { todayIn } from '../../shared/presentation/business-time';
import { daysLate, expectedWords, presentDelivery } from '../../shared/presentation/delivery';
import { orderContents } from '../../shared/presentation/order-contents';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Pager } from '../../shared/ui/pager/pager';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { ReceivingListState } from './receiving-list-state';
import { placeOf } from './receiving-presentation';

/**
 * The deliveries still to come: a row per approved order that has something left to receive, soonest expected first. Each says what is
 * coming, from whom, where to and when, and leads to one next step, Receive. Quantities only: no amount appears on this page.
 */
@Component({
  selector: 'app-receiving-page',
  imports: [
    RouterLink,
    PageHeader,
    SearchBox,
    Button,
    Icon,
    StatusChip,
    Pager,
    EmptyState,
    Skeleton,
    ApiErrorAlert,
  ],
  providers: [ReceivingListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receiving-page.html',
  styleUrl: './receiving-page.scss',
})
export class ReceivingPage {
  protected readonly state = inject(ReceivingListState);
  private readonly session = inject(SessionState);

  /** Nothing to search yet: a search box for an empty list would only get in the way. */
  protected readonly bare = computed(
    () =>
      !this.state.loadingFirst() &&
      this.state.items().length === 0 &&
      !this.state.query.isFiltered() &&
      this.state.error() === null,
  );

  protected readonly rows = computed(() => {
    const today = todayIn(this.session.timeZoneId());
    return this.state.items().map((order) => {
      const late = daysLate(order, today);
      return {
        id: order.id,
        what: orderContents(order),
        from: `${order.number}, ${order.supplierName}`,
        about: `${expectedWords(order.expectedDate, late)}, for ${placeOf(order)}`,
        delivery: presentDelivery(order.deliveryState, late),
      };
    });
  });
}
