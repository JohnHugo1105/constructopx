import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { formatDate } from '../../shared/presentation/business-time';
import { Icon } from '../../shared/ui/icon/icon';
import { SearchBox } from '../../shared/ui/search-box/search-box';
import { Query } from './operations-api';
import { fields, value } from './desk';

/**
 * How a register is narrowed: a search that runs as the person types, a choice between everything and what is still open, and the dates
 * (with the export of those dates) one tap away. What is asked while the list is still loading is kept and asked as soon as it has loaded.
 */
@Component({
  selector: 'app-register-controls',
  imports: [Icon, SearchBox],
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack stack--tight">
      <app-search-box
        [label]="'Search: ' + hint().toLowerCase()"
        [placeholder]="'Search by ' + hint().toLowerCase()"
        [value]="text('search')"
        (searched)="ask({ search: $event })"
      />
      <div class="filter-chips" role="group" aria-label="Show">
        <button
          type="button"
          class="filter-chip"
          [attr.aria-pressed]="!query()['open']"
          (click)="ask({ open: '' })"
        >
          All
        </button>
        <button
          type="button"
          class="filter-chip"
          [attr.aria-pressed]="!!query()['open']"
          (click)="ask({ open: true })"
        >
          {{ openLabel() }}
        </button>
        <button
          #datesButton
          type="button"
          class="filter-chip"
          aria-controls="register-dates"
          [class.filter-chip--set]="!!period()"
          [attr.aria-expanded]="datesOpen()"
          (click)="datesOpen.set(!datesOpen())"
        >
          {{ period() || (exportable() ? 'Dates and export' : 'Dates') }}
          <app-icon [name]="datesOpen() ? 'close' : 'chevron-down'" [size]="16" />
        </button>
      </div>
      @if (datesOpen()) {
        <form
          class="panel panel__body stack stack--tight"
          id="register-dates"
          (submit)="dates($event)"
        >
          <div class="grid">
            <label
              >From<input class="input" type="date" name="from" [value]="text('from')"
            /></label>
            <label>To<input class="input" type="date" name="to" [value]="text('to')" /></label>
          </div>
          <div class="cluster">
            <button class="btn" [disabled]="busy()">Show these dates</button>
            @if (exportable()) {
              <button class="btn" type="submit" name="export" [disabled]="busy()">
                Export CSV
              </button>
            }
          </div>
        </form>
      }
    </div>
  `,
})
export class RegisterControls {
  /** What the search looks through, as in "Customer, job or bill". */
  readonly hint = input.required<string>();
  readonly openLabel = input('Open only');
  readonly query = input.required<Query>();
  readonly busy = input(false);
  readonly exportable = input(false);
  readonly changed = output<Query>();
  readonly download = output<Query>();

  protected readonly datesOpen = signal(false);
  private readonly datesButton = viewChild.required<ElementRef<HTMLButtonElement>>('datesButton');

  /** Asked for and not sent yet. */
  private readonly wanted = signal<Query | null>(null);

  /** The dates the list is narrowed to, in words; empty for any date. */
  protected readonly period = computed(() => {
    const [from, to] = [this.text('from'), this.text('to')];
    if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
    if (from) return `From ${formatDate(from)}`;
    return to ? `Up to ${formatDate(to)}` : '';
  });

  constructor() {
    effect(() => {
      const query = this.wanted();
      if (!query || this.busy()) return;
      untracked(() => {
        this.wanted.set(null);
        this.changed.emit(query);
      });
    });
  }

  protected text(name: string): string {
    return String(this.query()[name] ?? '');
  }

  protected ask(part: Query): void {
    this.wanted.set(this.withPart(part));
  }

  protected dates(event: SubmitEvent): void {
    const data = fields(event);
    const query = this.withPart({ from: value(data, 'from'), to: value(data, 'to') });
    if ((event.submitter as HTMLButtonElement | null)?.name === 'export') {
      this.download.emit(query);
      return;
    }
    this.wanted.set(query);
    this.datesOpen.set(false);
    this.datesButton().nativeElement.focus();
  }

  /** The query with some of it changed, from its first page and without what was cleared. */
  private withPart(part: Query): Query {
    const all: Query = { ...this.query(), ...this.wanted(), ...part, page: 1 };
    return Object.fromEntries(Object.entries(all).filter(([, asked]) => asked !== ''));
  }
}

@Component({
  selector: 'app-register-pages',
  styleUrl: './operations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (page(); as p) {
      @if (p.total > p.pageSize || p.page > 1) {
        <nav class="cluster" aria-label="Pages">
          <button
            type="button"
            class="btn"
            [disabled]="busy() || p.page <= 1"
            (click)="moved.emit(p.page - 1)"
          >
            Previous
          </button>
          <span class="text-muted">Page {{ p.page }}, {{ p.total }} in all</span>
          <button
            type="button"
            class="btn"
            [disabled]="busy() || p.page * p.pageSize >= p.total"
            (click)="moved.emit(p.page + 1)"
          >
            Next
          </button>
        </nav>
      }
    }
  `,
})
export class RegisterPages {
  readonly page = input.required<{ page: number; pageSize: number; total: number } | null>();
  readonly busy = input(false);
  readonly moved = output<number>();
}
