import { NgTemplateOutlet } from '@angular/common';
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
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiError, asApiError } from '../../core/api/api-error';
import { ToastService } from '../../core/notifications/toast-service';
import { SessionState } from '../../core/session/session-state';
import { formatDate, formatDateTime, todayIn } from '../../shared/presentation/business-time';
import { daysLate, expectedWords, presentDelivery } from '../../shared/presentation/delivery';
import { orderContents } from '../../shared/presentation/order-contents';
import { Alert } from '../../shared/ui/alert/alert';
import { ApiErrorAlert } from '../../shared/ui/api-error-alert/api-error-alert';
import { Button } from '../../shared/ui/button/button';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { ReasonDialog } from '../../shared/ui/reason-dialog/reason-dialog';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { Viewport } from '../../shared/ui/viewport/viewport';
import { ReceiveDeliveryDialog } from './receive-delivery-dialog';
import { ReceivingApi } from './receiving-api';
import { formatQuantity, notOpenMessage, placeOf, stillToCome } from './receiving-presentation';
import { ReceivingDelivery, ReceivingOrder } from './receiving.models';

type Dialog = 'receive' | 'voidDelivery';

/**
 * One order to receive against, named by what is on it: what is still to come and where it is going, how much of each item is here, and
 * the deliveries recorded so far. The one primary action is Record delivery, shown only while there is something left to receive. A
 * delivery entered by mistake can be voided, with a reason. Quantities only: no amount appears on this page.
 */
@Component({
  selector: 'app-receiving-order-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeader,
    Button,
    Alert,
    ApiErrorAlert,
    Skeleton,
    StatusChip,
    Ruler,
    ReasonDialog,
    ReceiveDeliveryDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receiving-order-page.html',
  styleUrl: './receiving-order-page.scss',
})
export class ReceivingOrderPage {
  /** Bound from the route. */
  readonly id = input.required<string>();

  protected readonly viewport = inject(Viewport);
  private readonly api = inject(ReceivingApi);
  private readonly session = inject(SessionState);
  private readonly toast = inject(ToastService);

  protected readonly order = signal<ReceivingOrder | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<ApiError | null>(null);
  protected readonly dialog = signal<Dialog | null>(null);
  /** The delivery the person is voiding while the reason dialog is open. */
  protected readonly voidTarget = signal<ReceivingDelivery | null>(null);

  protected readonly view = computed(() => {
    const order = this.order();
    if (!order) return null;
    const timeZone = this.session.timeZoneId();
    const anyLeft = order.lines.some((line) => line.remainingQuantity > 0);
    const late = order.status === 'Approved' ? daysLate(order, todayIn(timeZone)) : 0;
    return {
      what: orderContents({
        number: order.number,
        firstLine: order.lines[0]?.description,
        lineCount: order.lines.length,
      }),
      from: `${order.number}, ${order.supplierName}`,
      toCome: stillToCome(order.lines),
      place: placeOf(order),
      expected: expectedWords(order.expectedDate, late),
      supplierReference: order.supplierReference,
      delivery: presentDelivery(order.deliveryState, late),
      showDelivery: order.status === 'Approved',
      // An order that can't take a delivery says why, in words. An approved order with items still to come that still can't take one
      // belongs to an archived project.
      notOpen: notOpenMessage(order.status),
      archived: order.status === 'Approved' && anyLeft && !order.canRecord,
      lines: order.lines.map((line) => ({
        id: line.id,
        description: line.description,
        received: `${formatQuantity(line.receivedQuantity)} of ${formatQuantity(line.orderedQuantity)} ${line.unit} here`,
        left:
          line.remainingQuantity > 0
            ? `${formatQuantity(line.remainingQuantity)} ${line.unit} to come`
            : 'All here',
        complete: line.remainingQuantity <= 0,
        label: `${line.description}: ${formatQuantity(line.receivedQuantity)} ${line.unit} here, ${formatQuantity(line.remainingQuantity)} ${line.unit} still to come.`,
        max: line.orderedQuantity,
        parts: [
          { fill: 'solid' as const, length: line.receivedQuantity, name: 'Already here', text: '' },
          {
            fill: 'open' as const,
            length: line.remainingQuantity,
            name: 'Still to come',
            text: '',
          },
        ],
      })),
      deliveries: order.deliveries.map((delivery) => ({
        id: delivery.id,
        void: delivery.status === 'Void',
        title: delivery.deliveryReceiptNumber
          ? `${formatDate(delivery.receivedDate)}, receipt ${delivery.deliveryReceiptNumber}`
          : formatDate(delivery.receivedDate),
        items: delivery.lines
          .map((line) => `${formatQuantity(line.quantity)} ${line.unit} ${line.description}`)
          .join(', '),
        note: delivery.note,
        recorded: `Recorded by ${delivery.recordedByName} on ${formatDateTime(delivery.recordedAtUtc, timeZone)}`,
        voided: delivery.voidedAtUtc
          ? `Voided by ${delivery.voidedByName} on ${formatDateTime(delivery.voidedAtUtc, timeZone)}`
          : null,
        canVoid: delivery.canVoid,
      })),
      moreDeliveries:
        order.deliveryCount > order.deliveries.length
          ? order.deliveryCount - order.deliveries.length
          : 0,
    };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id: string = this.id()): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.order.set(await firstValueFrom(this.api.getOrder(id)));
    } catch (failure) {
      this.loadError.set(asApiError(failure));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(which: Dialog): void {
    this.dialog.set(which);
  }

  protected closeDialog(): void {
    this.dialog.set(null);
    this.voidTarget.set(null);
  }

  protected openVoid(deliveryId: string): void {
    this.voidTarget.set(
      this.order()?.deliveries.find((delivery) => delivery.id === deliveryId) ?? null,
    );
    this.open('voidDelivery');
  }

  protected readonly voidDelivery = (reason: string) => {
    const order = this.order()!;
    const delivery = this.voidTarget()!;
    return this.api.voidDelivery(order.id, delivery.id, reason, delivery.version);
  };

  /** The delivery was recorded: the server sent the order back as it now stands, so there is nothing to refetch. */
  protected delivered(order: ReceivingOrder): void {
    this.order.set(order);
    this.dialog.set(null);
    this.toast.success('Delivery recorded.');
  }

  protected async voided(): Promise<void> {
    this.dialog.set(null);
    this.voidTarget.set(null);
    await this.load();
    this.toast.success('Delivery voided.');
  }

  protected async reloadAfterConflict(): Promise<void> {
    this.dialog.set(null);
    this.voidTarget.set(null);
    await this.load();
  }
}
