import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Desk, fields, value } from './desk';
import { Entry, Page } from './operations.models';
import { Query } from './operations-api';
import { RegisterControls, RegisterPages } from './register-controls';

@Component({
  selector: 'app-entries',
  imports: [RegisterControls, RegisterPages],
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div class="stack">
    <app-register-controls
      hint="Name or reference"
      [query]="query()"
      [busy]="busy()"
      [exportable]="!shop()"
      [openLabel]="shop() ? 'Pending cheques' : 'Pending only'"
      (changed)="load($event)"
      (download)="download($event)"
    />
    @if (!shop()) {
      <small>Dates filter scheduled payments by due date and other movements by entry date.</small>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @if (notice()) {
      <p role="status">{{ notice() }}</p>
    }
    @if (page(); as data) {
      @for (e of data.items; track e.id) {
        <div class="record stack compact">
          <div class="bar">
            <strong>{{ e.description }}</strong
            ><span class="num">{{ money(e.amountMinor) }}</span>
          </div>
          <p>
            {{ day(e.date) }} · {{ e.kind }} · {{ e.state }} · {{ e.account }}
            @if (e.destination) {
              → {{ e.destination }}
            }
          </p>
          @if (e.payee || e.department || e.reference) {
            <small>{{ e.payee }} {{ e.department }} {{ e.reference }}</small>
          }
          @if (e.due) {
            <p>Due {{ day(e.due) }}</p>
          }
          @if (e.postedOn && e.postedOn !== e.date) {
            <small>Posted {{ day(e.postedOn) }}</small>
          }
          @if (e.reason) {
            <small>{{ day(e.reversedOn) }} · {{ e.reason }}</small>
          }
          @if (e.state === 'Posted' || e.state === 'Pending') {
            @if (!shop() && (e.kind === 'Collection' || e.kind === 'Cheque')) {
              <small>{{
                session.can('shop.manage')
                  ? 'Manage this collection in Shop payments.'
                  : 'Ask the shop administrator about payment corrections.'
              }}</small>
            } @else if (edit() === e.id) {
              <form class="stack compact" (submit)="resolve($event, e)" (input)="dirty.emit(true)">
                <div class="row">
                  <label
                    >Action<select
                      name="state"
                      class="input"
                      #state
                      (change)="action.set(state.value)"
                    >
                      @if (e.state === 'Pending') {
                        <option value="Posted">
                          {{ e.kind === 'Cheque' ? 'Confirm clearance' : 'Confirm payment' }}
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
                </div>
                @if (action() !== 'Posted') {
                  <label
                    >Reason<input class="input" name="reason" maxlength="300" required
                  /></label>
                }
                <div class="row">
                  <button class="btn btn--primary" [disabled]="busy()">Save change</button
                  ><button type="button" class="btn" (click)="closeEdit()">Cancel</button>
                </div>
              </form>
            } @else {
              <div>
                <button class="btn" (click)="openEdit(e)">
                  {{
                    e.state === 'Pending'
                      ? e.kind === 'Cheque'
                        ? 'Review cheque'
                        : 'Record payment'
                      : 'Correct entry'
                  }}
                </button>
              </div>
            }
          }
        </div>
      } @empty {
        <p>No matching entries.</p>
      }
      <app-register-pages [page]="data" [busy]="busy()" (moved)="next($event)" />
    } @else if (busy()) {
      <p role="status">Loading entries…</p>
    }
  </div>`,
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
