import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionState } from '../../core/session/session-state';
import { formatDate, todayIn } from '../../shared/presentation/business-time';
import { formatMoney } from '../../shared/presentation/money';
import { orderContents } from '../../shared/presentation/order-contents';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { listDeliveryChip, presentStatus } from './purchasing-presentation';
import { PurchaseOrderListItem } from './purchasing.models';

/**
 * Purchase orders, a row each: what was ordered, its number and from whom, where it stands and what it costs. An approved order says how
 * far its delivery is, which is the question left once it is approved. The whole row opens the order.
 */
@Component({
  selector: 'app-order-rows',
  imports: [RouterLink, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="rows">
      @for (row of rows(); track row.id) {
        <li>
          <a
            class="list-row list-row--plain"
            [class.list-row--void]="row.cancelled"
            [routerLink]="['/purchasing/orders', row.id]"
          >
            <span class="list-row__text">
              <span class="list-row__title">{{ row.what }}</span>
              <span class="list-row__sub">{{ row.about }}</span>
            </span>
            <span class="list-row__tag">
              <app-status-chip
                [label]="row.chip.label"
                [tone]="row.chip.tone"
                [icon]="row.chip.icon"
              />
            </span>
            <b class="list-row__end">{{ row.total }}</b>
          </a>
        </li>
      }
    </ul>
  `,
})
export class OrderRows {
  readonly orders = input.required<readonly PurchaseOrderListItem[]>();
  /** Name the project on each row (the company's list); a project's own page leaves it out. */
  readonly showProject = input(true);

  private readonly session = inject(SessionState);

  protected readonly rows = computed(() => {
    const currency = this.session.currencyCode();
    const today = todayIn(this.session.timeZoneId());
    return this.orders().map((order) => ({
      id: order.id,
      cancelled: order.status === 'Cancelled',
      what: orderContents(order),
      about: [
        order.firstLine ? order.number : '',
        order.supplierName,
        this.showProject() ? order.projectName : '',
        formatDate(order.orderDate),
      ]
        .filter(Boolean)
        .join(', '),
      chip: listDeliveryChip(order, today) ?? presentStatus(order.status),
      total: formatMoney(order.grossMinor, currency),
    }));
  });
}
