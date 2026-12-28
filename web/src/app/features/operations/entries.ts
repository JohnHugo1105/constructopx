import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Alert } from '../../shared/ui/alert/alert';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Desk, fields, value } from './desk';
import { Entry, Page } from './operations.models';
import { Query } from './operations-api';
import { RegisterControls, RegisterPages } from './register-controls';

const KIND: Record<string, string> = {
  Expense: 'Expense paid',
  Payable: 'Bill',
  Transfer: 'Transfer',
  Funding: 'Funding received',
  Opening: 'Opening balance',
  Collection: 'Customer payment',
  Cheque: 'Cheque',
};

/** The money that came in and went out, one row each, with the one change a row can still take opening under it. */
@Component({
  selector: 'app-entries',
  imports: [Alert, EmptyState, Skeleton, StatusChip, RegisterControls, RegisterPages],
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <app-register-controls
        hint="Name or reference"
        [query]="query()"
        [busy]="busy()"
        [exportable]="!shop()"
        [openLabel]="shop() ? 'Pending cheques' : 'Not paid yet'"
        (changed)="load($event)"
        (download)="download($event)"
      />
      @if (error()) {
        <app-alert tone="danger" [title]="error()" />
      }
      @if (notice()) {
        <app-alert tone="success" [title]="notice()" />
      }
      @if (page(); as data) {
        @if (data.items.length === 0) {
          <app-empty-state
            icon="receipt"
            [title]="shop() ? 'No payments to show' : 'No movements to show'"
            message="Change the search or the dates to see others."
          />
        } @else {
          <section class="panel" [class.panel--busy]="busy()" aria-labelledby="entries-heading">
            <div class="panel__head">
              <h2 id="entries-heading" class="panel__title">
                {{ shop() ? 'Payments received' : 'Movements and bills' }}
              </h2>
            </div>
            <ul class="rows">
              @for (e of data.items; track e.id) {
                @let chip = standing(e);
                <li
                  class="list-row list-row--plain list-row--still"
                  [class.list-row--void]="e.state === 'Void' || e.state === 'Returned'"
                >
                  <span class="list-row__text">
                    <span class="list-row__title">{{ e.description }}</span>
                    @for (line of about(e); track $index) {
                      <span class="list-row__sub">{{ line }}</span>
                    }
                  </span>
                  <span class="list-row__tag">
                    @if (chip) {
                      <app-status-chip [label]="chip.label" [tone]="chip.tone" [icon]="chip.icon" />
                    }
                  </span>
                  <span class="list-row__end">
                    <b>{{ money(e.amountMinor) }}</b>
                  </span>
                  @if (e.state === 'Posted' || e.state === 'Pending') {
                    @if (!shop() && (e.kind === 'Collection' || e.kind === 'Cheque')) {
                      <small class="row-form">{{
                        session.can('shop.manage')
                          ? 'Change this payment in Shop, under Payments.'
                          : 'Ask the shop administrator to correct this payment.'
                      }}</small>
                    } @else if (edit() === e.id) {
                      <form
                        class="row-form"
                        (submit)="resolve($event, e)"
                        (input)="dirty.emit(true)"
                      >
                        <div class="grid">
                          <label
                            >Action<select
                              name="state"
                              class="input"
                              #state
                              (change)="action.set(state.value)"
                            >
                              @if (e.state === 'Pending') {
                                <option value="Posted">
                                  {{
                                    e.kind === 'Cheque' ? 'Confirm clearance' : 'Confirm payment'
                                  }}
                                </option>
                              }
                              @if (e.kind === 'Cheque') {
                                <option value="Returned">Record returned cheque</option>
                              }
                              <option value="Void">Void with reason</option>
                            </select></label
                          >
                          <label
                            >Date<input
                              class="input"
                              type="date"
                              name="date"
                              [value]="today"
                              [max]="today"
                              required
                          /></label>
                          @if (action() !== 'Posted') {
                            <label
                              >Reason<input class="input" name="reason" maxlength="300" required
                            /></label>
                          }
                        </div>
                        <div class="cluster">
                          <button class="btn btn--primary" [disabled]="busy()">Save change</button>
                          <button type="button" class="btn" (click)="closeEdit()">Cancel</button>
                        </div>
                      </form>
                    } @else {
                      <div class="row-do">
                        @let step =
                          e.state !== 'Pending'
                            ? 'Correct entry'
                            : e.kind === 'Cheque'
                              ? 'Review cheque'
                              : 'Record payment';
                        <button
                          type="button"
                          class="text-link"
                          [attr.aria-label]="step + ', ' + e.description"
                          (click)="openEdit(e)"
                        >
                          {{ step }}
                        </button>
                      </div>
                    }
                  }
                </li>
              }
            </ul>
            @if (!shop()) {
              <p class="rows__note">
                The dates above look at a bill's due date, and at the entry date of everything else.
              </p>
            }
          </section>
        }
        <app-register-pages [page]="data" [busy]="busy()" (moved)="next($event)" />
      } @else if (busy()) {
        <app-skeleton variant="card" [lines]="4" label="Loading entries" />
      }
    </div>
  `,
})
export class Entries extends Desk {
  readonly shop = input(false);
  readonly updated = output<void>();
  readonly dirty = output<boolean>();
  readonly page = signal<Page<Entry> | null>(null);
  readonly query = signal<Query>({});
  readonly edit = signal('');
  readonly action = signal('');
  ngOnInit() {
    void this.load({});
  }
  /** Where the entry stands, in the words of what it is: a bill is paid, a cheque clears. An entry that is simply recorded says nothing. */
  standing(e: Entry) {
    if (e.state === 'Void')
      return { label: 'Void', tone: 'neutral', icon: 'minus-circle' } as const;
    if (e.state === 'Returned')
      return { label: 'Returned', tone: 'danger', icon: 'error' } as const;
    if (e.state === 'Pending')
      return {
        label: e.kind === 'Cheque' ? 'Not cleared yet' : 'Not paid yet',
        tone: 'warning',
        icon: 'clock',
      } as const;
    const label = { Cheque: 'Cleared', Payable: 'Paid' }[e.kind];
    return label ? ({ label, tone: 'success', icon: 'check-circle' } as const) : null;
  }
  /** What it is, where the money was or went, and the dates that matter, a line each. */
  about(e: Entry) {
    const place = e.destination ? `${e.account} to ${e.destination}` : e.account;
    const who = [e.payee, e.department, e.reference]
      .filter((part) => part && part !== e.description)
      .join(', ');
    return [
      `${KIND[e.kind] ?? e.kind}, ${this.day(e.date)}, ${place}`,
      who,
      e.due ? `Due ${this.day(e.due)}` : '',
      e.postedOn && e.postedOn !== e.date ? `Recorded as paid ${this.day(e.postedOn)}` : '',
      e.reason ? [this.day(e.reversedOn), e.reason].filter(Boolean).join(': ') : '',
    ].filter(Boolean);
  }
  openEdit(e: Entry) {
    this.edit.set(e.id);
    this.action.set(e.state === 'Pending' ? 'Posted' : e.kind === 'Cheque' ? 'Returned' : 'Void');
    this.dirty.emit(false);
  }
  closeEdit() {
    this.edit.set('');
    this.dirty.emit(false);
  }
  next(page: number) {
    return this.load({ ...this.query(), page });
  }
  load(q: Query) {
    return this.run(async () => {
      this.page.set(await this.api.entries(this.shop(), q));
      this.query.set(q);
      this.edit.set('');
      this.dirty.emit(false);
    });
  }
  download(q: Query) {
    return this.run(() => this.api.export('cash', q));
  }
  resolve(event: SubmitEvent, e: Entry) {
    const f = fields(event);
    return this.run(async () => {
      await this.save(this.shop() ? 'shop/payments/change' : 'cash/entries/change', {
        id: e.id,
        version: e.version,
        date: value(f, 'date'),
        state: value(f, 'state'),
        reason: value(f, 'reason'),
      });
      this.edit.set('');
      this.dirty.emit(false);
      this.updated.emit();
      this.page.set(await this.api.entries(this.shop(), this.query()));
    });
  }
}
