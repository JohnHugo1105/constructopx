import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { map, of, switchMap } from 'rxjs';
import { asApiError } from '../../core/api/api-error';
import { SessionState } from '../../core/session/session-state';
import { formatDateWithWeekday, todayIn } from '../../shared/presentation/business-time';
import { daysLate, expectedWords } from '../../shared/presentation/delivery';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { LeadPanel } from '../../shared/ui/lead-panel/lead-panel';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { ReceivingApi } from './receiving-api';
import { formatQuantity, placeOf, stillToCome } from './receiving-presentation';
import { ReceivingOrder } from './receiving.models';

/** How many items of the order fit the panel; the order's own page has them all. */
const LINES_SHOWN = 3;

/** What arrives next and how much of it is still to come: the lead of a warehouse keeper's day. Quantities only, never a price. */
@Component({
  selector: 'app-next-delivery-lead',
  imports: [RouterLink, LeadPanel, Ruler, ApiErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error(); as problem) {
      <app-api-error-alert
        [error]="problem"
        [allowRetry]="true"
        reloadLabel="Try again"
        (reload)="resource.reload()"
      />
    } @else if (view(); as lead) {
      <app-lead-panel [title]="lead.title" [strip]="lead.strip">
        <p leadText>{{ lead.text }}</p>
        @if (lead.lines.length > 0) {
          <ul class="lines">
            @for (line of lead.lines; track line.id) {
              <li>
                <span class="line">
                  <b>{{ line.name }}</b>
                  <span>{{ line.words }}</span>
                </span>
                <app-ruler size="mini" [label]="line.label" [parts]="line.parts" [max]="line.max" />
              </li>
            }
          </ul>
        }
        @if (lead.id) {
          <a leadActions class="btn btn--on-panel" [routerLink]="['/receiving', lead.id]">
            Receive this delivery
          </a>
        }
        @if (lead.id) {
          <a leadActions class="btn btn--panel-ghost" routerLink="/receiving">{{ lead.all }}</a>
        }
      </app-lead-panel>
    } @else {
      <app-lead-panel title="The next delivery" [loading]="true" />
    }
  `,
  styles: `
    .lines {
      display: grid;
      gap: 14px;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 16px;
      margin-bottom: 7px;
      color: var(--panel-muted);
    }
  `,
})
export class NextDeliveryLead {
  private readonly api = inject(ReceivingApi);
  private readonly session = inject(SessionState);

  protected readonly resource = rxResource({
    stream: () =>
      this.api
        .listOrders({ search: '', page: 1, pageSize: 1 })
        .pipe(
          switchMap((page) =>
            page.items[0]
              ? this.api
                  .getOrder(page.items[0].id)
                  .pipe(map((order) => ({ order, waiting: page.orderCount })))
              : of({ order: null, waiting: 0 }),
          ),
        ),
  });

  protected readonly error = computed(() => {
    const failure = this.resource.error();
    return failure ? asApiError(failure) : null;
  });
  protected readonly view = computed(() => {
    if (!this.resource.hasValue()) return null;
    const { order, waiting } = this.resource.value();
    return order
      ? present(order, waiting, todayIn(this.session.timeZoneId()))
      : {
          id: null,
          strip: ['Deliveries'],
          title: 'No delivery is on its way',
          text: 'An approved order with something still to arrive shows here.',
          lines: [],
          all: '',
        };
  });
}

function present(order: ReceivingOrder, waiting: number, today: string) {
  const toCome = order.lines.filter((line) => line.remainingQuantity > 0);
  const amount = (quantity: number, unit: string) => `${formatQuantity(quantity)} ${unit}`;
  return {
    id: order.id,
    strip: [order.supplierName, order.number],
    title: stillToCome(toCome),
    text: `${expectedWords(order.expectedDate, daysLate(order, today), formatDateWithWeekday)}, for ${placeOf(order)}.`,
    lines: toCome.slice(0, LINES_SHOWN).map((line) => ({
      id: line.id,
      name: line.description,
      words: `${formatQuantity(line.receivedQuantity)} of ${amount(line.orderedQuantity, line.unit)} here`,
      label: `${line.description}: ${amount(line.receivedQuantity, line.unit)} here, ${amount(line.remainingQuantity, line.unit)} still to come.`,
      max: line.orderedQuantity,
      parts: [
        { fill: 'solid' as const, length: line.receivedQuantity, name: 'Already here', text: '' },
        { fill: 'open' as const, length: line.remainingQuantity, name: 'Still to come', text: '' },
      ],
    })),
    all: waiting > 1 ? `See all ${waiting} deliveries` : 'See deliveries',
  };
}
