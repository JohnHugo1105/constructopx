import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { SessionState } from '../../core/session/session-state';
import { Ruler } from '../../shared/ui/ruler/ruler';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { presentFit } from './order-fit-presentation';
import { PurchasingApi } from './purchasing-api';

/**
 * What approving a draft order would do to its budget, for the person who has to decide. It informs the decision and never stands in its
 * way: when the figures can't be read the page says so and the order can still be approved.
 */
@Component({
  selector: 'app-order-fit',
  imports: [Ruler, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stack' },
  template: `
    @for (fact of facts(); track fact.title) {
      <section [class]="'fact fact--' + fact.tone">
        <h2 class="fact__title">{{ fact.title }}</h2>
        @if (fact.bar; as bar) {
          <app-ruler
            size="plain"
            [label]="bar.label"
            [parts]="bar.parts"
            [marks]="bar.marks"
            [max]="bar.max"
          />
        }
        @if (fact.text) {
          <p>{{ fact.text }}</p>
        }
        @if (fact.list.length > 0) {
          <ul class="list">
            @for (item of fact.list; track item) {
              <li>{{ item }}</li>
            }
          </ul>
        }
      </section>
    } @empty {
      @if (fit.isLoading()) {
        <app-skeleton variant="card" [lines]="3" label="Checking the order against the budget" />
      } @else if (fit.error()) {
        <section class="fact">
          <h2 class="fact__title">The budget check isn't available right now</h2>
          <p>You can still decide from the order itself.</p>
          <p><button type="button" class="text-link" (click)="fit.reload()">Try again</button></p>
        </section>
      }
    }
  `,
  styles: `
    :host {
      --ruler-key: 96px;
    }

    .list {
      display: grid;
      gap: var(--space-1);
      margin: 0;
      padding-left: 1.1em;
    }
  `,
})
export class OrderFitFacts {
  readonly orderId = input.required<string>();
  /** Changes when the order is saved again, so the figures are read again. */
  readonly version = input.required<number>();

  private readonly api = inject(PurchasingApi);
  private readonly currency = inject(SessionState).currencyCode;

  protected readonly fit = rxResource({
    params: () => ({ id: this.orderId(), version: this.version() }),
    stream: ({ params }) => this.api.budgetFit(params.id),
  });
  protected readonly facts = computed(() =>
    this.fit.hasValue() ? presentFit(this.fit.value(), this.currency()) : [],
  );
}
