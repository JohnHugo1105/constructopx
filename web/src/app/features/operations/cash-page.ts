import { ChangeDetectionStrategy, Component, effect, signal, untracked } from '@angular/core';
import { protectUnsavedWork } from '../../core/navigation/unsaved-work';
import { Alert } from '../../shared/ui/alert/alert';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { Desk, amount, fields, value } from './desk';
import { Entries } from './entries';
import { Summary } from './operations.models';

/** The shop's money: what one day brought in and paid out beside what should be on hand, and the movements and bills behind it. */
@Component({
  selector: 'app-cash-page',
  imports: [PageHeader, Alert, Icon, Skeleton, Entries],
  styleUrl: './operations.scss',
  templateUrl: './cash-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CashPage extends Desk {
  readonly date = signal(this.today);
  readonly info = signal<Summary | null>(null);
  readonly mode = signal('Day');
  readonly kind = signal('Expense');
  readonly accounts = [
    { key: 'cashMinor', label: 'Cash' },
    { key: 'gCashMinor', label: 'GCash' },
    { key: 'bankMinor', label: 'Bank' },
  ] as const;
  /** Asked by the leave guard before the router leaves the page with a half-typed movement or count. */
  readonly canLeave = protectUnsavedWork(this.unsaved);
  constructor() {
    super();
    // Changing the view closes the open form, so nothing typed is left to protect.
    effect(() => {
      this.mode();
      untracked(() => this.unsaved.set(false));
    });
    void this.load(this.today);
  }
  load(date: string) {
    return this.run(async () => {
      const info = await this.api.day('cash', date);
      this.info.set(info);
      this.date.set(date);
      // A closed day shows no count form, so nothing typed is left to protect.
      if (info.closedThrough && date <= info.closedThrough) this.unsaved.set(false);
    });
  }
  async refresh() {
    this.mode.set('Day');
    this.info.set(await this.api.day('cash', this.date()));
  }
  record(event: SubmitEvent) {
    const f = fields(event);
    return this.run(async () => {
      const kind = this.kind();
      await this.save('cash/entries', {
        entry: {
          kind,
          date: value(f, 'date'),
          amountMinor: amount(f, 'amount'),
          description: value(f, 'description'),
          account: value(f, 'account'),
          destination: value(f, 'destination') || null,
          department: value(f, 'department'),
          reference: value(f, 'reference'),
          due: value(f, 'due') || null,
          payee: value(f, 'payee'),
          tin: value(f, 'tin'),
          address: value(f, 'address'),
          tax: value(f, 'tax') || 'Unclassified',
        },
        occurrences: Number(value(f, 'months') || 1),
      });
      await this.refresh();
    });
  }
  close(event: SubmitEvent) {
    const f = fields(event);
    return this.run(async () => {
      await this.save('cash/close', {
        date: this.date(),
        expected: this.info()?.expected,
        counted: {
          cashMinor: amount(f, 'cashMinor'),
          gCashMinor: amount(f, 'gCashMinor'),
          bankMinor: amount(f, 'bankMinor'),
        },
        explanation: value(f, 'explanation'),
      });
      await this.refresh();
    });
  }
}
