import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { formatDateTime } from '../../shared/presentation/business-time';
import { Alert } from '../../shared/ui/alert/alert';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { Desk } from './desk';
import { Feature, Plan, Quote } from './operations.models';

/** What the company's plan covers, and asking for more: choose features, see the price, request it, and pay the operator outside the app. */
@Component({
  selector: 'app-plan-page',
  imports: [PageHeader, Alert, Skeleton],
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      title="Subscription"
      description="Projects, budgets, actual costs, workers and team tools are included."
    />
    <div class="stack">
      @if (error()) {
        <app-alert tone="danger" [title]="error()">
          <button alertActions type="button" class="btn" (click)="refresh()">Reload plan</button>
        </app-alert>
      }
      @if (notice()) {
        <app-alert tone="success" [title]="notice()" />
      }
      @if (plan(); as info) {
        <div class="split">
          <div class="stack split__lead">
            @if (info.pending; as pending) {
              <section class="panel" aria-labelledby="pending-heading">
                <div class="panel__head">
                  <h2 id="pending-heading" class="panel__title">Awaiting payment confirmation</h2>
                </div>
                <div class="panel__body stack">
                  <p>
                    <strong
                      >{{ money(pending.totalMinor) }} for {{ pending.months }}
                      {{ pending.months === 1 ? 'month' : 'months' }}</strong
                    >
                    <small>{{ pending.breakdown }} per month</small>
                  </p>
                  <p>{{ info.instructions }}</p>
                  <p>
                    Reference to quote when you pay<br /><strong>{{ pending.id }}</strong>
                  </p>
                  <button type="button" class="btn" [disabled]="busy()" (click)="refresh()">
                    Check payment status
                  </button>
                  @if (cancelling()) {
                    <p>Only cancel if you have not paid.</p>
                    <div class="cluster">
                      <button
                        type="button"
                        class="btn btn--danger"
                        [disabled]="busy()"
                        (click)="cancel()"
                      >
                        Confirm cancellation
                      </button>
                      <button type="button" class="btn" (click)="cancelling.set(false)">
                        Keep request
                      </button>
                    </div>
                  } @else {
                    <button type="button" class="btn btn--ghost" (click)="cancelling.set(true)">
                      Cancel request
                    </button>
                  }
                </div>
              </section>
            } @else if (selected().length && (!renewal() || canRenew())) {
              <section class="panel" aria-labelledby="price-heading">
                <div class="panel__head">
                  <h2 id="price-heading" class="panel__title">What it costs</h2>
                </div>
                <div class="panel__body stack">
                  <label
                    >Pay for<select
                      #term
                      class="input"
                      [disabled]="busy()"
                      [value]="months()"
                      (change)="period(term.value)"
                    >
                      <option value="1">1 month</option>
                      <option value="3">3 months</option>
                      <option value="12">12 months</option>
                    </select></label
                  >
                  @if (quote(); as price) {
                    <p aria-live="polite">
                      <strong>Total due {{ money(price.totalMinor) }}</strong>
                      <small>{{ price.breakdown }} per month</small>
                      @if (price.bundle) {
                        <small
                          >{{ price.bundle }} applied, you save {{ money(price.savingsMinor) }} this
                          term</small
                        >
                      }
                    </p>
                    <p class="text-muted">
                      Access starts after the operator verifies your payment. You will not be
                      charged automatically.
                    </p>
                    <button
                      type="button"
                      class="btn btn--primary"
                      [disabled]="busy() || !info.instructions"
                      (click)="request()"
                    >
                      Request this plan
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="btn btn--primary"
                      [disabled]="busy()"
                      (click)="review()"
                    >
                      Review price
                    </button>
                  }
                </div>
              </section>
            }
            @if (info.latest; as paid) {
              <section class="panel" aria-labelledby="paid-heading">
                <div class="panel__head">
                  <h2 id="paid-heading" class="panel__title">Last confirmed payment</h2>
                </div>
                <div class="panel__body">
                  <p>
                    <strong
                      >{{ money(paid.totalMinor) }} for {{ paid.months }}
                      {{ paid.months === 1 ? 'month' : 'months' }}</strong
                    >
                    <small>{{ paid.breakdown }} per month</small>
                    <small>Term ends {{ when(paid.endsAtUtc) }}</small>
                  </p>
                </div>
                <p class="rows__note">
                  Renew the same features now or change them after the term ends. No automatic
                  charges.
                </p>
              </section>
            }
          </div>

          @if (!info.pending) {
            <section class="panel" aria-labelledby="features-heading">
              <div class="panel__head">
                <h2 id="features-heading" class="panel__title">
                  {{
                    renewal()
                      ? 'Renew active features'
                      : allIncluded()
                        ? 'Your features'
                        : 'Choose features'
                  }}
                </h2>
              </div>
              <ul class="rows">
                @for (feature of info.features; track feature.code) {
                  <li>
                    <label
                      class="list-row"
                      [class.list-row--pick]="isForSale(feature)"
                      [class.list-row--plain]="!isForSale(feature)"
                      [class.list-row--still]="!isForSale(feature)"
                    >
                      @if (isForSale(feature)) {
                        <input
                          type="checkbox"
                          class="tick"
                          [disabled]="busy() || renewal() || !info.instructions"
                          [checked]="selected().includes(feature.code)"
                          (change)="toggle(feature.code)"
                        />
                      }
                      <span class="list-row__text">
                        <span class="list-row__title">{{ feature.name }}</span>
                        <span class="list-row__sub">{{ feature.description }}</span>
                        @if (!feature.included && info.active.includes(feature.code)) {
                          <span class="list-row__sub">Active now</span>
                        }
                      </span>
                      <span class="list-row__end">{{
                        feature.included
                          ? 'Included'
                          : feature.monthlyMinor
                            ? money(feature.monthlyMinor) + ' / month'
                            : (feature.unavailableReason ?? 'Price pending')
                      }}</span>
                    </label>
                  </li>
                }
              </ul>
              @if (allIncluded()) {
                <p class="rows__note">
                  Every feature is included for your company. There is nothing to add.
                </p>
              } @else if (!info.instructions) {
                <p class="rows__note">
                  Contact your service operator for prices and payment instructions. Your current
                  access stays available.
                </p>
              } @else if (renewal()) {
                <p class="rows__note">
                  {{
                    canRenew()
                      ? 'Your current selection stays fixed until the term ends.'
                      : 'Contact the operator for renewal prices.'
                  }}
                </p>
              }
            </section>
          }
        </div>
      } @else if (busy()) {
        <app-skeleton variant="card" [lines]="4" label="Loading your subscription" />
      }
    </div>
  `,
})
export class PlanPage extends Desk {
  readonly plan = signal<Plan | null>(null);
  readonly selected = signal<string[]>([]);
  readonly months = signal(1);
  readonly quote = signal<Quote | null>(null);
  readonly renewal = () =>
    !!this.plan()?.features.some((f) => !f.included && this.plan()?.active.includes(f.code));
  readonly canRenew = () =>
    !this.plan()?.features.some(
      (f) => !f.included && this.plan()?.active.includes(f.code) && !f.monthlyMinor,
    );
  /** True when no feature is left to add, so the page lists what the company has and offers no choice. */
  readonly allIncluded = () => !!this.plan()?.features.every((f) => f.included);
  readonly cancelling = signal(false);
  constructor() {
    super();
    void this.refresh();
  }
  when(end: string | null) {
    return formatDateTime(end, this.session.timeZoneId());
  }
  /** Offered at a price, so it gets a tick box; what is included only says so. */
  isForSale(feature: Feature) {
    return !feature.included && !!feature.monthlyMinor;
  }
  toggle(code: string) {
    this.quote.set(null);
    this.selected.update((set) =>
      set.includes(code) ? set.filter((x) => x !== code) : [...set, code],
    );
  }
  period(term: string) {
    this.months.set(Number(term));
    this.quote.set(null);
  }
  review() {
    return this.run(async () =>
      this.quote.set(await this.api.quote(this.selected(), this.months())),
    );
  }
  refresh() {
    return this.run(async () => {
      this.quote.set(null);
      const next = await this.api.plan();
      if (this.plan()?.pending && !next.pending && next.latest?.id === this.plan()?.pending?.id) {
        await this.session.initialize();
        this.notice.set('Payment confirmed. Your features are active.');
      }
      this.plan.set(next);
      this.cancelling.set(false);
      this.selected.set(
        next.features
          .filter((f) => !f.included && next.active.includes(f.code) && f.monthlyMinor)
          .map((f) => f.code),
      );
    });
  }
  request() {
    return this.run(async () => {
      const price = this.quote();
      if (!price) return;
      const pending = await this.api.request(price, this.requestId.current);
      this.requestId.renew();
      this.plan.update((p) => p && { ...p, pending });
      this.quote.set(null);
    });
  }
  cancel() {
    return this.run(async () => {
      const pending = this.plan()?.pending;
      if (!pending) return;
      await this.api.cancel(pending);
      this.cancelling.set(false);
      this.plan.update((p) => p && { ...p, pending: null });
      this.notice.set('Request cancelled.');
    });
  }
}
