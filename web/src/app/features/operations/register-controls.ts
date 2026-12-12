import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Query } from './operations-api';
import { fields, value } from './desk';

@Component({
  selector: 'app-register-controls',
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <form class="stack compact" (submit)="filter($event)">
    <div class="row">
      <label
        >Search<input
          class="input"
          name="search"
          maxlength="200"
          [value]="query()['search'] || ''"
          type="search"
          [placeholder]="hint()"
      /></label>
      <label class="checks"
        ><input type="checkbox" name="open" [checked]="query()['open']" />{{ openLabel() }}</label
      >
      <button class="btn" [disabled]="busy()">Apply filters</button>
    </div>
    <details>
      <summary>{{ exportable() ? 'Dates and export' : 'Filter by date' }}</summary>
      <div class="row">
        <label
          >From<input class="input" type="date" name="from" [value]="query()['from'] || ''"
        /></label>
        <label>To<input class="input" type="date" name="to" [value]="query()['to'] || ''" /></label>
        @if (exportable()) {
          <button class="btn" type="submit" name="export" [disabled]="busy()">Export CSV</button>
        }
      </div>
    </details>
  </form>`,
})
export class RegisterControls {
  readonly hint = input.required<string>();
  readonly openLabel = input('Open only');
  readonly query = input.required<Query>();
  readonly busy = input(false);
  readonly exportable = input(false);
  readonly changed = output<Query>();
  readonly download = output<Query>();
  filter(event: SubmitEvent) {
    const data = fields(event);
    const query: Query = { open: data.has('open'), page: 1 };
    for (const key of ['search', 'from', 'to']) if (value(data, key)) query[key] = value(data, key);
    if ((event.submitter as HTMLButtonElement | null)?.name === 'export') this.download.emit(query);
    else this.changed.emit(query);
  }
}

@Component({
  selector: 'app-register-pages',
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (page(); as p) {
      @if (p.total > p.pageSize || p.page > 1) {
        <div class="bar">
          <button class="btn" [disabled]="busy() || p.page <= 1" (click)="moved.emit(p.page - 1)">
            Previous
          </button>
          <span>Page {{ p.page }} · {{ p.total }} records</span>
          <button
            class="btn"
            [disabled]="busy() || p.page * p.pageSize >= p.total"
            (click)="moved.emit(p.page + 1)"
          >
            Next
          </button>
        </div>
      }
    }
  `,
})
export class RegisterPages {
  readonly page = input.required<{ page: number; pageSize: number; total: number } | null>();
  readonly busy = input(false);
  readonly moved = output<number>();
}
