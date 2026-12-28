import {
  ChangeDetectionStrategy,
  Component,
  signal,
  computed,
  effect,
  untracked,
} from '@angular/core';
import { whenAskedToRecord } from '../../core/navigation/start-recording';
import { protectUnsavedWork } from '../../core/navigation/unsaved-work';
import { Alert } from '../../shared/ui/alert/alert';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { Icon } from '../../shared/ui/icon/icon';
import { PageHeader } from '../../shared/ui/page-header/page-header';
import { Skeleton } from '../../shared/ui/skeleton/skeleton';
import { StatusChip } from '../../shared/ui/status-chip/status-chip';
import { Desk, amount, fields, value } from './desk';
import { Entries } from './entries';
import { RegisterControls, RegisterPages } from './register-controls';
import { Account, Department, Job, Option, Page, Statement, Summary } from './operations.models';
import { Query } from './operations-api';

/**
 * The workshop's counter: its jobs, the payments on them, what customers owe and the day's report, one switch apart. A job opens in place
 * with its next step; several jobs of one customer are ticked to be billed or paid together.
 */
@Component({
  selector: 'app-shop-page',
  imports: [
    PageHeader,
    Alert,
    EmptyState,
    Icon,
    Skeleton,
    StatusChip,
    Entries,
    RegisterControls,
    RegisterPages,
  ],
  styleUrl: './operations.scss',
  templateUrl: './shop-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopPage extends Desk {
  readonly mode = signal('Jobs');
  readonly views = [
    { mode: 'Jobs', label: 'Jobs' },
    { mode: 'Payments', label: 'Payments' },
    { mode: 'Balances', label: 'Balances' },
    { mode: 'Report', label: 'Daily report' },
  ] as const;
  /** One of the four views, rather than a form or a printed request. */
  readonly inViews = computed(() => this.views.some((view) => view.mode === this.mode()));
  readonly canCharge = this.session.permit('costs.write');
  readonly kind = signal('Counter');
  readonly method = signal('Cash');
  readonly projects = signal<Option[]>([]);
  readonly query = signal<Query>({});
  readonly jobs = signal<Page<Job> | null>(null);
  readonly selected = signal<Job[]>([]);
  /** There is not one job yet, rather than none that matches: then there is nothing to search or to narrow. */
  readonly isEmpty = computed(
    () => this.jobs()?.items.length === 0 && !Object.values(this.query()).some(Boolean),
  );
  /** The jobs show tick boxes, to bill or collect several together. */
  readonly picking = signal(false);
  readonly shown = computed(() => {
    const jobs = this.jobs()?.items ?? [];
    return this.picking() ? jobs.filter((job) => this.owes(job)) : jobs;
  });
  readonly hasOwed = computed(() => !!this.jobs()?.items.some((job) => this.owes(job)));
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
  readonly stages = {
    Received: { label: 'Received', tone: 'neutral', icon: 'clock' },
    InProgress: { label: 'In progress', tone: 'info', icon: 'play' },
    Ready: { label: 'Ready', tone: 'info', icon: 'check' },
    Released: { label: 'Released', tone: 'success', icon: 'check-circle' },
    Void: { label: 'Void', tone: 'neutral', icon: 'minus-circle' },
  } as const;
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
    whenAskedToRecord(() => void this.startJob());
  }
  /** The Record button works on this page too: what is half typed in another form is asked about before it goes. */
  private async startJob() {
    if (this.mode() !== 'New' && (await this.canLeave())) this.start('New');
  }
  async refresh(q: Query = {}) {
    this.mode.set('Jobs');
    this.selected.set([]);
    this.query.set(q);
    // Reloading the list closes any reason being typed on a row; otherwise the rows stay until the new ones are here.
    if (this.unsaved()) this.jobs.set(null);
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
  /** A payment or a billing request is for one customer, so the first job ticked decides whose the others are. */
  canChoose(job: Job) {
    const [first] = this.selected();
    return (
      this.chosen(job) ||
      ((!first || first.customer === job.customer) && this.selected().length < 100)
    );
  }
  stopPicking() {
    this.picking.set(false);
    this.selected.set([]);
  }
  collectFrom(job: Job) {
    this.selected.set([job]);
    this.start('Collect');
  }
  billOne(job: Job) {
    this.selected.set([job]);
    return this.bill();
  }
  /** Opens one of the four views, read afresh. */
  open(view: string) {
    if (view === 'Balances') void this.balances();
    else if (view === 'Report') void this.report(this.today);
    else if (view === 'Payments') this.start(view);
    else void this.load(this.query());
  }

  owes(job: Job) {
    return job.stage !== 'Void' && job.kind !== 'Internal' && job.outstandingMinor > 0;
  }
  /** What is said under a job's amount: who carries it, or how much of it is still to come in. */
  standing(job: Job) {
    if (job.stage === 'Void') return '';
    if (job.kind === 'Internal') return 'internal work';
    if (!this.owes(job)) return 'paid';
    if (job.due && job.due < this.today) return `${this.money(job.outstandingMinor)} overdue`;
    return job.paidMinor > 0 ? `${this.money(job.outstandingMinor)} owed` : 'not paid yet';
  }
  jobCount(count: number) {
    return count === 1 ? '1 job' : `${count} jobs`;
  }
  sumOf(job: Job) {
    const less = job.discountMinor ? `, less ${this.money(job.discountMinor)}` : '';
    return `${job.quantity} ${job.unit} at ${this.money(job.unitPriceMinor)}${less}`;
  }
  factsOf(job: Job) {
    const facts: [string, string | null | undefined | false][] = [
      ['Work', this.sumOf(job)],
      ['Department', job.department],
      ['Payment due', job.due && this.day(job.due)],
      ['Promised', job.promised && this.day(job.promised)],
      ['Pending cheques', !!job.pendingMinor && this.money(job.pendingMinor)],
      ['Warehouse issues', !!job.issuedMinor && this.money(job.issuedMinor)],
      ['After direct costs', job.contributionMinor != null && this.money(job.contributionMinor)],
      ['Receipt or invoice', job.reference],
      ['Notes', job.notes],
      ['Why it was voided', job.voidReason],
    ];
    return facts.flatMap(([name, text]) => (text ? [{ name, text }] : []));
  }
  balanceWords(account: Account) {
    return [
      account.overdueMinor ? `${this.money(account.overdueMinor)} overdue` : 'Nothing overdue',
      ...(account.pendingMinor
        ? [`${this.money(account.pendingMinor)} in cheques not cleared yet`]
        : []),
    ].join(', ');
  }
  departmentWords(department: Department) {
    const { cashMinor, gCashMinor, bankMinor } = department.collections;
    return [
      this.jobCount(department.jobs),
      `${this.money(department.contributionMinor)} after direct costs`,
      ...(department.internalMinor
        ? [`internal work ${this.money(department.internalMinor)}`]
        : []),
      ...(cashMinor ? [`${this.money(cashMinor)} in cash`] : []),
      ...(gCashMinor ? [`${this.money(gCashMinor)} by GCash`] : []),
      ...(bankMinor ? [`${this.money(bankMinor)} by bank`] : []),
    ].join(', ');
  }
  start(mode: string) {
    this.error.set('');
    this.notice.set('');
    this.kind.set('Counter');
    this.method.set('Cash');
    this.picking.set(false);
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
      this.stopPicking();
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
