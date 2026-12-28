import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
  input,
  output,
  untracked,
} from '@angular/core';
import { protectUnsavedWork } from '../../core/navigation/unsaved-work';
import { Alert } from '../../shared/ui/alert/alert';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Desk, fields, value } from './desk';
import { RegisterControls, RegisterPages } from './register-controls';
import { Option, Page, Supply } from './operations.models';
import { Query } from './operations-api';

@Component({
  selector: 'app-stock-picker',
  imports: [Alert, RegisterPages],
  styleUrl: './operations.scss',
  styles: `
    .find {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-2);
      align-items: end;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <div class="stack stack--tight">
    <div class="find">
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
      <button
        class="btn"
        type="button"
        [attr.aria-label]="'Search ' + label()"
        [disabled]="busy()"
        (click)="load(search.value)"
      >
        Search
      </button>
    </div>
    @if (error()) {
      <app-alert tone="danger" [title]="error()" />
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

/** Tools lent and consumables given to employees: who has what, what is still out, and taking it back. */
@Component({
  selector: 'app-supplies-page',
  imports: [
    PageHeader,
    Alert,
    EmptyState,
    Icon,
    Skeleton,
    StatusChip,
    RegisterControls,
    RegisterPages,
    StockPicker,
  ],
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
  /** Nothing was ever issued, rather than nothing that matches: then there is nothing to search or to narrow. */
  readonly isEmpty = computed(
    () => this.page()?.items.length === 0 && !Object.values(this.query()).some(Boolean),
  );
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
  startIssue() {
    this.notice.set('');
    this.error.set('');
    this.adding.set(true);
  }
  standing(row: Supply) {
    if (row.loan && row.outstanding) {
      const late = !!row.due && row.due < this.today;
      return late
        ? ({ label: 'Overdue', tone: 'danger', icon: 'error' } as const)
        : ({ label: 'On loan', tone: 'info', icon: 'clock' } as const);
    }
    if (row.loan) return { label: 'Returned', tone: 'success', icon: 'check-circle' } as const;
    return row.returnedOn
      ? ({ label: 'Issue reversed', tone: 'neutral', icon: 'minus-circle' } as const)
      : ({ label: 'Used', tone: 'neutral', icon: 'check' } as const);
  }
  /** Who has it and since when, what is still out, and what was said when it came back, a line each. */
  about(row: Supply) {
    const out = row.loan && row.outstanding;
    return [
      [row.employee, row.department, this.day(row.date), row.jobNumber].filter(Boolean).join(', '),
      out
        ? [
            `${row.outstanding} ${row.unit ?? ''} still out`.replace('  ', ' '),
            row.due ? `due ${this.day(row.due)}` : '',
          ]
            .filter(Boolean)
            .join(', ')
        : '',
      row.returnedOn ? `${this.day(row.returnedOn)}: ${row.inspection ?? ''}` : '',
    ].filter(Boolean);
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
