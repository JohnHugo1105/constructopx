import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { formatDateTime } from '../../shared/presentation/business-time';
import { Desk } from './desk';
import { Plan, Quote } from './operations.models';

@Component({
  selector: 'app-plan-page',
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div class="stack">
    <h1>Company subscription</h1>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
      <button class="btn" (click)="refresh()">Reload plan</button>
    }
    @if (notice()) {
      <p role="status">{{ notice() }}</p>
    }
    @if (plan(); as info) {
      <p>Projects, budgets, actual costs, workers and team tools are included.</p>
      @if (info.latest; as paid) {
        <section class="card stack compact">
          <h2>Last confirmed payment</h2>
          <p>{{ paid.breakdown }} per month</p>
          <p>
            {{ money(paid.totalMinor) }} for {{ paid.months }}
            {{ paid.months === 1 ? 'month' : 'months' }} · Term ends
            {{ when(paid.endsAtUtc) }}
          </p>
          <small
            >Renew the same features now or change them after the term ends. No automatic
            charges.</small
          >
        </section>
      }
      @if (info.pending; as pending) {
        <section class="card stack">
          <h2>Awaiting payment confirmation</h2>
          <p>{{ pending.breakdown }} per month</p>
          <strong
            >{{ money(pending.totalMinor) }} for {{ pending.months }}
            {{ pending.months === 1 ? 'month' : 'months' }}</strong
          >
          <p>{{ info.instructions }}</p>
          <p>Reference to quote when you pay<br />{{ pending.id }}</p>
          <button class="btn" [disabled]="busy()" (click)="refresh()">Check payment status</button>
          @if (cancelling()) {
            <p>Only cancel if you have not paid.</p>
            <button class="btn btn--danger" [disabled]="busy()" (click)="cancel()">
              Confirm cancellation
            </button>
            <button class="btn" (click)="cancelling.set(false)">Keep request</button>
          } @else {
            <button class="btn btn--ghost" (click)="cancelling.set(true)">Cancel request</button>
          }
        </section>
      } @else {
        <section class="card stack compact">
          <h2>
            {{
              renewal()
                ? 'Renew active features'
                : allIncluded()
                  ? 'Your features'
                  : 'Choose features'
            }}
          </h2>
          @if (allIncluded()) {
            <small>Every feature is included for your company. There is nothing to add.</small>
          }
          @if (renewal()) {
            <small>{{
              canRenew()
                ? 'Your current selection stays fixed until the term ends.'
                : 'Contact the operator for renewal prices.'
            }}</small>
          }
          @for (feature of info.features; track feature.code) {
            <label class="checks record">
              @if (!feature.included && feature.monthlyMinor) {
                <input
                  type="checkbox"
                  [disabled]="busy() || renewal() || !info.instructions"
                  [checked]="selected().includes(feature.code)"
                  (change)="toggle(feature.code)"
                />
              }
              <span
                >{{ feature.name }}
                @if (!feature.included && info.active.includes(feature.code)) {
                  · Active
                }
                <small>{{ feature.description }}</small>
              </span>
              {{
                feature.included
                  ? 'Included'
                  : feature.monthlyMinor
                    ? money(feature.monthlyMinor) + ' / month'
                    : (feature.unavailableReason ?? 'Price pending')
              }}
            </label>
          }
          @if (!info.instructions && !allIncluded()) {
            <p>
              Contact your service operator for prices and payment instructions. Your current access
              stays available.
            </p>
          }
          @if (selected().length && (!renewal() || canRenew())) {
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
              @if (price.bundle) {
                <p>
                  {{ price.bundle }} applied · You save {{ money(price.savingsMinor) }} this term.
                </p>
              }
              <p>{{ price.breakdown }} per month</p>
              <strong aria-live="polite">Total due {{ money(price.totalMinor) }}</strong>
              <p>
                Access starts after the operator verifies your payment. You will not be charged
                automatically.
              </p>
              <button
                class="btn btn--primary"
                [disabled]="busy() || !info.instructions"
                (click)="request()"
              >
                Request this plan
              </button>
            } @else {
              <button class="btn btn--primary" [disabled]="busy()" (click)="review()">
                Review price
              </button>
            }
          }
        </section>
      }
    } @else if (busy()) {
      <p role="status">Loading your subscription…</p>
    }
  </div>`,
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
