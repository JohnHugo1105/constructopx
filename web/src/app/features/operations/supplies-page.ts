import {
  ChangeDetectionStrategy,
  Component,
  effect,
  signal,
  input,
  output,
  untracked,
} from '@angular/core';
import { protectUnsavedWork } from '../../core/navigation/unsaved-work';
import { Desk, fields, value } from './desk';
import { RegisterControls, RegisterPages } from './register-controls';
import { Option, Page, Supply } from './operations.models';
import { Query } from './operations-api';

@Component({
  selector: 'app-stock-picker',
  imports: [RegisterPages],
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div class="stack compact">
    <div class="row">
      <label
        >Find {{ label()
        }}<input
          #search
          class="input"
          type="search"
          maxlength="100"
          (input)="$event.stopPropagation()"
          (keydown.enter)="$event.preventDefault(); load(search.value)"
      /></label>
      <button class="btn" type="button" (click)="load(search.value)" [disabled]="busy()">
        Search {{ label() }}
      </button>
    </div>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    <label
      >{{ label() === 'employee' ? 'Employee' : 'Warehouse item' }}
      <select
        class="input"
        [name]="field()"
        [value]="selectedId()"
        #selection
        required
        (change)="select(selection.value)"
      >
        <option value="">Choose {{ label() }}</option>
        @for (option of page()?.items; track option.id) {
          <option [value]="option.id">{{ option.name }}</option>
        }
      </select>
    </label>
    @if (page()?.total === 0) {
      <small>{{
        label() === 'employee'
          ? 'No active employees found. Check the worker directory.'
          : 'No items found. Receive tools or consumables in Stock first.'
      }}</small>
    }
    <app-register-pages [page]="page()" [busy]="busy()" (moved)="load(term(), $event)" />
  </div>`,
})
export class StockPicker extends Desk {
  readonly field = input.required<string>();
  readonly label = input.required<string>();
  readonly selectedId = signal('');
  readonly chosen = output<Option | undefined>();
  readonly page = signal<Page<Option> | null>(null);
  readonly term = signal('');
  ngOnInit() {
    void this.load('');
  }
  select(id: string) {
    this.selectedId.set(id);
    this.chosen.emit(this.page()?.items.find((o) => o.id === id));
  }
  load(term: string, page = 1) {
    return this.run(async () => {
      const result = await this.api.options(
        this.field() === 'workerId' ? 'employees' : 'items',
        term,
        page,
      );
      this.term.set(term);
      this.selectedId.set('');
      this.page.set(result);
      this.chosen.emit(undefined);
    });
  }
}

@Component({
  selector: 'app-supplies-page',
  imports: [RegisterControls, RegisterPages, StockPicker],
  styleUrl: './operations.scss',
  templateUrl: './supplies-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuppliesPage extends Desk {
  readonly adding = signal(false);
  readonly item = signal<Option | undefined>(undefined);
  readonly edit = signal('');
  readonly page = signal<Page<Supply> | null>(null);
  readonly query = signal<Query>({});
  /** Asked by the leave guard before the router leaves the page with a half-typed issue or return. */
  readonly canLeave = protectUnsavedWork(this.unsaved);
  constructor() {
    super();
    // Closing the issue or return form discards it, so nothing typed is left to protect.
    effect(() => {
      this.adding();
      this.edit();
      untracked(() => this.unsaved.set(false));
    });
    void this.load({});
  }
  async refresh(q: Query) {
    this.adding.set(false);
    this.edit.set('');
    this.item.set(undefined);
    this.query.set(q);
    this.page.set(await this.api.supplies(q));
  }
  load(q: Query) {
    return this.run(() => this.refresh(q));
  }
  next(page: number) {
    return this.load({ ...this.query(), page });
  }
  issue(event: SubmitEvent) {
    const f = fields(event);
    return this.run(async () => {
      await this.save('supplies/issues', {
        workerId: value(f, 'workerId'),
        itemId: value(f, 'itemId'),
        date: value(f, 'date'),
        department: value(f, 'department'),
        quantity: Number(value(f, 'quantity')),
        due: value(f, 'due') || null,
        jobNumber: value(f, 'job'),
      });
      await this.refresh({});
    });
  }
  receive(event: SubmitEvent, row: Supply) {
    const f = fields(event);
    return this.run(async () => {
      await this.save('supplies/returns', {
        id: row.id,
        version: row.version,
        date: value(f, 'date'),
        quantity: row.loan ? Number(value(f, 'quantity')) : row.quantity,
        inspection: value(f, 'inspection'),
      });
      await this.refresh(this.query());
    });
  }
}
