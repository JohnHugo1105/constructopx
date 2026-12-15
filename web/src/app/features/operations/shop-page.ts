import {
  ChangeDetectionStrategy,
  Component,
  signal,
  computed,
  effect,
  untracked,
} from '@angular/core';
import { protectUnsavedWork } from '../../core/navigation/unsaved-work';
import { Desk, amount, fields, value } from './desk';
import { Entries } from './entries';
import { RegisterControls, RegisterPages } from './register-controls';
import { Account, Department, Job, Option, Page, Statement, Summary } from './operations.models';
import { Query } from './operations-api';

@Component({
  selector: 'app-shop-page',
  imports: [Entries, RegisterControls, RegisterPages],
  styleUrl: './operations.scss',
  templateUrl: './shop-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopPage extends Desk {
  readonly mode = signal('Jobs');
  readonly canCharge = this.session.permit('costs.write');
  readonly kind = signal('Counter');
  readonly method = signal('Cash');
  readonly projects = signal<Option[]>([]);
  readonly query = signal<Query>({});
  readonly jobs = signal<Page<Job> | null>(null);
  readonly selected = signal<Job[]>([]);
  readonly billable = computed(() =>
    this.selected().every((j) => j.kind === 'Account' && !j.statement),
  );
  readonly accounts = signal<Page<Account> | null>(null);
  readonly summary = signal<Summary | null>(null);
  readonly departments = signal<Page<Department> | null>(null);
  readonly statement = signal<Statement | null>(null);
  readonly nextStage = {
    Received: 'InProgress',
    InProgress: 'Ready',
    Ready: 'Released',
    Released: null,
    Void: null,
  } as const;
  readonly labels = {
    Received: 'Received',
    InProgress: 'In progress',
    Ready: 'Ready',
    Released: 'Released',
    Void: 'Void',
  };
  /** Asked by the leave guard before the router leaves the page with a half-typed job or payment. */
  readonly canLeave = protectUnsavedWork(this.unsaved);
  constructor() {
    super();
    // Changing the view closes the open form, so nothing typed is left to protect.
    effect(() => {
      this.mode();
      untracked(() => this.unsaved.set(false));
    });
    void this.load({});
  }
  async refresh(q: Query = {}) {
    this.mode.set('Jobs');
    this.selected.set([]);
    this.query.set(q);
    this.jobs.set(null);
    // Reloading the list closes any reason or payment being typed on a row.
    this.unsaved.set(false);
    this.jobs.set(await this.api.jobs(q));
  }
  load(q: Query, keep = false) {
    return this.run(async () => {
      if (!keep) {
        await this.refresh(q);
        return;
      }
      this.jobs.set(await this.api.jobs(q));
      this.query.set(q);
      // Paging replaces the list and closes any row's open void form.
      this.unsaved.set(false);
    });
  }
  next(page: number) {
    return this.load({ ...this.query(), page }, true);
  }
  download(q: Query) {
    return this.run(() => this.api.export('shop', q));
  }
  chosen(job: Job) {
    return this.selected().some((j) => j.id === job.id);
  }
  toggle(job: Job) {
    this.selected.update((list) =>
      this.chosen(job) ? list.filter((x) => x.id !== job.id) : [...list, job],
    );
  }
  start(mode: string) {
    this.error.set('');
    this.notice.set('');
    this.kind.set('Counter');
    this.method.set('Cash');
    this.mode.set(mode);
  }
  type(kind: string) {
    this.kind.set(kind);
    if (kind === 'Internal' && this.canCharge() && !this.projects().length)
      void this.run(async () => this.projects.set(await this.api.projects()));
  }
  create(event: SubmitEvent) {
    const f = fields(event);
    return this.run(async () => {
      const job = {
        kind: this.kind(),
        date: value(f, 'date'),
        description: value(f, 'description'),
        department: value(f, 'department'),
        customer: value(f, 'customer'),
        unitPriceMinor: amount(f, 'price'),
        quantity: Number(value(f, 'quantity')),
        unit: value(f, 'unit'),
        completed: f.has('completed'),
        reference: value(f, 'reference'),
        notes: value(f, 'notes'),
        address: value(f, 'address'),
        tin: value(f, 'tin'),
        tax: value(f, 'tax') || 'Unclassified',
        discountMinor: amount(f, 'discount', true),
        commissionMinor: amount(f, 'commission', true),
        materialsMinor: amount(f, 'materials', true),
        laborMinor: amount(f, 'labor', true),
        due: value(f, 'due') || null,
        promised: value(f, 'promised') || null,
        projectId: value(f, 'project') || null,
      };
      await this.save('shop/jobs', {
        job,
        paidInto: value(f, 'account') || null,
        paymentReference: value(f, 'paymentReference'),
      });
      await this.refresh();
    });
  }
  change(job: Job, event?: SubmitEvent) {
    const reason = event ? value(fields(event), 'reason') : null;
    return this.run(async () => {
      await this.save('shop/jobs/change', {
        id: job.id,
        version: job.version,
        stage: event ? 'Void' : this.nextStage[job.stage],
        reason,
      });
      await this.refresh(this.query());
    });
  }
  bill(existing?: Job) {
    return this.run(async () => {
      const id =
        existing?.id ??
        (await this.save('shop/statements', { jobs: this.selected().map((j) => j.id) }));
      this.selected.set([]);
      this.mode.set('Statement');
      this.statement.set(null);
      this.statement.set(await this.api.statement(id));
    });
  }
  print() {
    window.print();
  }
  collect(event: SubmitEvent) {
    const f = fields(event);
    return this.run(async () => {
      const cheque = this.method() === 'Cheque';
      const amountMinor = amount(f, 'total');
      const shares = this.selected().map((j) => ({
        jobId: j.id,
        amountMinor: this.selected().length === 1 ? amountMinor : amount(f, j.id),
      }));
      await this.save('shop/payments', {
        payment: {
          kind: cheque ? 'Cheque' : 'Collection',
          date: value(f, 'date'),
          description: this.selected()[0].customer,
          amountMinor,
          account: cheque ? 'Bank' : this.method(),
          reference: value(f, 'ref'),
          due: value(f, 'due') || null,
        },
        shares,
      });
      await this.refresh(this.query());
    });
  }
  balances(page = 1) {
    return this.run(async () => {
      this.accounts.set(await this.api.receivables(page));
      this.mode.set('Balances');
    });
  }
  report(date: string, page = 1) {
    return this.run(async () => {
      const [summary, departments] = await Promise.all([
        this.api.day('shop', date),
        this.api.departments(date, page),
      ]);
      this.summary.set(summary);
      this.departments.set(departments);
      this.mode.set('Report');
    });
  }
}
