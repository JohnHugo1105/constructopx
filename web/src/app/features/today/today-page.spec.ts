import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ApiError } from '../../core/api/api-error';
import { Permission } from '../../core/session/permissions';
import { SessionState } from '../../core/session/session-state';
import { buttonNamed, settle, text, texts } from '../../testing/dom';
import { pageOf, signInForTest } from '../../testing/session-fixture';
import { BillingApi } from '../billing/billing-api';
import { receivables } from '../billing/billing.fixtures';
import { InventoryApi } from '../inventory/inventory-api';
import { hammers, listItemOf } from '../inventory/inventory.fixtures';
import { NeedsActionApi } from '../needs-action/needs-action-api';
import { NeedsActionState } from '../needs-action/needs-action-state';
import {
  actionGroup,
  actionRow,
  everyGroup,
  warehouseKeeperResult,
} from '../needs-action/needs-action.fixtures';
import { NeedsActionResult } from '../needs-action/needs-action.models';
import { OutlookApi } from '../outlook/outlook-api';
import { CompanyOutlook } from '../outlook/outlook.models';
import { outlookFixture } from '../outlook/testing/outlook-fixtures';
import { PayrollApi } from '../payroll/payroll-api';
import { listRun } from '../payroll/payroll.fixtures';
import { ReceivingApi } from '../receiving/receiving-api';
import { listItem as orderToCome, receivingOrder } from '../receiving/receiving.fixtures';
import { SiteDiaryApi } from '../site-diary/site-diary-api';
import { listItem as report } from '../site-diary/site-diary.fixtures';
import { SubcontractsApi } from '../subcontracts/subcontracts-api';
import { listItem as subcontract } from '../subcontracts/subcontracts.fixtures';
import { TimeClockApi } from '../timeclock/timeclock-api';
import { dayOf, dayRow } from '../timeclock/timeclock.fixtures';
import { TodayPage } from './today-page';

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Blank {}

const ACCOUNTANT = {
  roles: ['Accountant'],
  permissions: [
    Permission.projectsRead,
    Permission.costsRead,
    Permission.billingRead,
    Permission.billingManage,
    Permission.subcontractsRead,
    Permission.subcontractsApprove,
  ],
};
const HR = {
  roles: ['HrOfficer'],
  permissions: [
    Permission.projectsRead,
    Permission.attendanceWrite,
    Permission.timeClockReview,
    Permission.payrollRead,
    Permission.payrollRun,
  ],
};
const WAREHOUSE = {
  roles: ['WarehouseKeeper'],
  permissions: [Permission.projectsRead, Permission.receivingRecord, Permission.inventoryRead],
};
const company: CompanyOutlook = { projectCount: 4, attentionCount: 2, project: outlookFixture() };
const broken = () =>
  throwError(
    () =>
      new ApiError({ status: 503, title: 'Service unavailable', detail: 'Try again in a moment.' }),
  );

interface Options {
  readonly person?: Parameters<typeof signInForTest>[2];
  readonly waiting?: () => Observable<NeedsActionResult>;
  readonly outlook?: () => Observable<CompanyOutlook>;
  /** What the side panels read; each can be replaced to see what happens when it fails. */
  readonly filledIn?: () => Observable<unknown>;
  readonly runs?: () => Observable<unknown>;
  readonly payable?: () => Observable<unknown>;
  readonly stock?: () => Observable<unknown>;
  readonly settle?: boolean;
}

async function open(options: Options = {}) {
  const get = vi.fn(options.waiting ?? (() => of(everyGroup())));
  const count = vi.fn(() => of({ total: 0 }));
  const outlooks = vi.fn(options.outlook ?? (() => of(company)));
  const filledIn = vi.fn(options.filledIn ?? (() => of({ onSite: { count: 12 }, deliveries: [] })));
  const payable = vi.fn(options.payable ?? (() => of(pageOf([subcontract()]))));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'today', component: TodayPage },
        { path: '**', component: Blank },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: NeedsActionApi, useValue: { get, count } },
      { provide: OutlookApi, useValue: { company: outlooks } },
      { provide: BillingApi, useValue: { receivables: () => of(receivables()) } },
      { provide: TimeClockApi, useValue: { days: () => of(dayOf([dayRow()])) } },
      {
        provide: ReceivingApi,
        useValue: {
          listOrders: () => of({ items: [orderToCome()], orderCount: 1, page: 1, pageSize: 1 }),
          getOrder: () => of(receivingOrder()),
        },
      },
      { provide: SiteDiaryApi, useValue: { filledIn, list: () => of(pageOf([report()])) } },
      { provide: SubcontractsApi, useValue: { list: payable } },
      { provide: PayrollApi, useValue: { list: options.runs ?? (() => of(pageOf([listRun()]))) } },
      {
        provide: InventoryApi,
        useValue: { list: options.stock ?? (() => of(pageOf([listItemOf(hammers())], 24))) },
      },
    ],
  });
  await signInForTest(
    TestBed.inject(SessionState),
    TestBed.inject(HttpTestingController),
    options.person ?? {},
  );
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/today', TodayPage);
  if (options.settle === false) harness.fixture.detectChanges();
  else await settle(harness.fixture);
  return {
    harness,
    root: harness.fixture.nativeElement as HTMLElement,
    get,
    count,
    outlooks,
    filledIn,
    payable,
  };
}

describe('TodayPage: what it opens with', () => {
  it('leads people who follow costs with where the project that needs them will finish', async () => {
    const { root } = await open();

    expect(text(root, 'app-outlook-lead h2')).toBe('On course to finish ₱10.84M over budget');
    expect(text(root, 'app-waiting-list h2')).toBe('Waiting for you');
    // The site in the side panel is the same project the lead is about.
    expect(text(root, 'app-site-digest')).toContain('12 workers');
    expect(text(root, 'app-site-digest')).toContain('Poured the second-floor slab.');
    // The page keeps its name for screen readers and the browser tab; the answer is the visible headline.
    expect(text(root, 'h1.visually-hidden, .visually-hidden h1')).toBe('Today');
  });

  it('leads an accountant with what clients owe, and shows what goes out beside it', async () => {
    const { root, outlooks, payable } = await open({ person: ACCOUNTANT });

    expect(text(root, 'app-receivables-lead h2')).toBe('₱976K is late from clients');
    expect(text(root, 'app-payable-digest .list-row__title')).toBe('Dela Cruz Electrical');
    expect(text(root, 'app-payable-digest .list-row__end')).toBe('₱247,000.00');
    expect(payable).toHaveBeenCalledWith(expect.objectContaining({ toPay: true }));
    // Only what is on the page is read.
    expect(outlooks).not.toHaveBeenCalled();
  });

  it('leads an HR officer with the hours to confirm, and shows the latest payroll beside them', async () => {
    const { root } = await open({
      person: HR,
      waiting: () =>
        of({ groups: [actionGroup('time-clock-to-review', [actionRow({ id: 'p1' })])] }),
    });

    expect(text(root, 'app-hours-lead h2')).toBe('Hours of 1 worker are ready to confirm');
    expect(text(root, 'app-pay-digest')).toContain('Prepared, not approved yet');
    expect(text(root, 'app-pay-digest .money')).toBe('₱12,475.00');
  });

  it('leads a warehouse keeper with the next delivery and the stock, with no price anywhere', async () => {
    const { root } = await open({
      person: WAREHOUSE,
      waiting: () => of(warehouseKeeperResult()),
    });

    expect(text(root, 'app-next-delivery-lead h2')).toBe('2 items still to come');
    expect(text(root, 'app-stock-digest .list-row__title')).toBe('Claw hammer 16 oz');
    expect(text(root, 'app-stock-digest a.text-link')).toBe('All 24 items');
    expect(root.textContent).not.toMatch(/₱|PHP|\d+\.\d{2}/);
  });

  it('opens with the plain heading and the waiting list for a role no figure belongs to', async () => {
    const { root } = await open({
      person: { roles: ['Helper'], permissions: [Permission.projectsRead, Permission.tasksUse] },
    });

    expect(text(root, 'h1')).toBe('Today');
    expect(root.querySelector('app-lead-panel')).toBeNull();
    expect(root.querySelector('app-waiting-list')).not.toBeNull();
  });

  it('shows no waiting list to someone who acts on nothing, and does not ask for one', async () => {
    const { root, get } = await open({
      person: { roles: ['Viewer'], permissions: [Permission.projectsRead, Permission.costsRead] },
    });

    expect(root.querySelector('app-outlook-lead')).not.toBeNull();
    expect(root.querySelector('app-waiting-list')).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('starts a new company off with its first project', async () => {
    const empty = () => of({ projectCount: 0, attentionCount: 0, project: null });
    const manager = await open({ outlook: empty });
    expect(text(manager.root, 'app-empty-state')).toContain('Add your first project.');
    expect(buttonNamed(manager.root, 'New project').getAttribute('href')).toBe('/projects/new');
    expect(manager.root.querySelector('app-site-digest')).toBeNull();
    TestBed.resetTestingModule();

    const viewer = await open({
      outlook: empty,
      person: { roles: ['Viewer'], permissions: [Permission.projectsRead, Permission.costsRead] },
    });
    expect(text(viewer.root, 'app-empty-state')).toContain(
      'A project manager can add the first project.',
    );
    expect(viewer.root.querySelector('app-empty-state a')).toBeNull();
  });

  it.each([
    [4, 0, 'None of 4 open projects needs a look'],
    [4, 1, '1 of 4 open projects needs a look'],
    [4, 2, '2 of 4 open projects need a look'],
  ])(
    'says how the other projects do: %d projects, %d to look at',
    async (projectCount, attentionCount, words) => {
      const { root } = await open({
        outlook: () => of({ ...company, projectCount, attentionCount }),
      });

      expect(texts(root, 'app-site-digest li').at(-1)).toContain(words);
    },
  );

  it('leaves that line out while the project of the lead is the only open one', async () => {
    const { root } = await open({
      outlook: () => of({ ...company, projectCount: 1, attentionCount: 1 }),
    });

    expect(texts(root, 'app-site-digest li')).toHaveLength(2);
    expect(root.textContent).not.toContain('needs a look');
  });

  it('shows no crew and no site report for a project nobody is building, only how the others do', async () => {
    const planned = outlookFixture({ projectStatus: 'Planning' });
    const { root, filledIn } = await open({ outlook: () => of({ ...company, project: planned }) });

    expect(root.querySelector('app-site-digest')).toBeNull();
    expect(filledIn).not.toHaveBeenCalled();
    expect(text(root, '[aria-labelledby="projects-digest-title"] .panel__body')).toBe(
      '2 of 4 open projects need a look.',
    );
    TestBed.resetTestingModule();

    // The last project was finished: no open project is left to count.
    const finished = outlookFixture({ projectStatus: 'Completed' });
    const last = await open({
      outlook: () => of({ projectCount: 0, attentionCount: 0, project: finished }),
    });
    expect(text(last.root, 'app-outlook-lead h2')).toBe('Finished ₱8.71M under budget');
    expect(last.root.querySelector('#projects-digest-title')).toBeNull();
    expect(last.root.textContent).not.toContain('open projects');
  });
});

describe('TodayPage: reading it again', () => {
  it('sets the number on the menu from the list it shows, so the two always agree', async () => {
    await open();

    // 12 orders and 11 deliveries, and one in each of the other nine groups.
    expect(TestBed.inject(NeedsActionState).count()).toBe(32);
  });

  it('reads everything again when the tab comes back to the front, at most every 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T08:00:00Z'));
    try {
      const smaller = {
        groups: [actionGroup('bonds-to-attend', [actionRow({ id: 'bond-1' })], 5)],
      };
      const answers = [everyGroup(), smaller];
      const { harness, get, count, outlooks } = await open({ waiting: () => of(answers.shift()!) });
      // The frame starts this listener once; the page registers its own reload with the same state.
      const state = TestBed.inject(NeedsActionState);
      state.refreshWhenVisible(TestBed.inject(DestroyRef));

      // Straight back to the tab: what is on the screen is seconds old.
      document.dispatchEvent(new Event('visibilitychange'));
      await settle(harness.fixture);
      expect(get).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + 31_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await settle(harness.fixture);
      expect(get).toHaveBeenCalledTimes(2);
      expect(outlooks).toHaveBeenCalledTimes(2);
      // The page's own read sets the badge: the number alone is not asked for.
      expect(count).not.toHaveBeenCalled();
      expect(state.count()).toBe(5);

      document.dispatchEvent(new Event('visibilitychange'));
      await settle(harness.fixture);
      expect(get).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the shape of the page while it loads', async () => {
    const pending = new Subject<NeedsActionResult>();
    const { harness, root } = await open({ waiting: () => pending, settle: false });

    expect(root.querySelector('app-waiting-list app-skeleton')).not.toBeNull();
    expect(root.querySelector('app-waiting-list app-empty-state')).toBeNull();

    pending.next(everyGroup());
    pending.complete();
    await settle(harness.fixture);
    expect(root.querySelectorAll('app-waiting-list .list-row')).toHaveLength(11);
  });
});

describe('TodayPage: when something could not be read', () => {
  it('says so, keeps what did load, and tries again', async () => {
    let fail = true;
    const { harness, root } = await open({ waiting: () => (fail ? broken() : of(everyGroup())) });

    expect(text(root, 'app-api-error-alert')).toContain('Try again in a moment.');
    // Not "Nothing is waiting for you": nobody knows that yet.
    expect(root.querySelector('app-waiting-list')).toBeNull();
    expect(root.querySelector('app-outlook-lead')).not.toBeNull();

    fail = false;
    buttonNamed(root, 'Try again').click();
    await settle(harness.fixture);
    expect(root.querySelector('app-api-error-alert')).toBeNull();
    expect(root.querySelectorAll('app-waiting-list .list-row')).toHaveLength(11);
  });

  it('does not leave an HR officer with a panel that loads for ever', async () => {
    const { root } = await open({ person: HR, waiting: broken });

    expect(root.querySelector('app-hours-lead')).toBeNull();
    expect(texts(root, 'app-api-error-alert')).toHaveLength(1);
  });

  it('says a side panel could not be loaded, never that there is nothing in it', async () => {
    let fail = true;
    const { harness, root } = await open({
      person: ACCOUNTANT,
      payable: () => (fail ? broken() : of(pageOf([subcontract()]))),
    });

    const panel = root.querySelector('app-payable-digest')!;
    expect(text(panel, '[role="status"]')).toContain("This couldn't be loaded.");
    expect(panel.textContent).not.toContain('No certified claim');

    fail = false;
    buttonNamed(panel, 'Try again').click();
    await settle(harness.fixture);
    expect(text(panel, '.list-row__title')).toBe('Dela Cruz Electrical');
  });

  it.each([
    ['the latest payroll', HR, { runs: broken }, 'app-pay-digest', 'No payroll yet'],
    ['the stock', WAREHOUSE, { stock: broken }, 'app-stock-digest', 'Nothing is in stock yet'],
    ['the site', {}, { filledIn: broken }, 'app-site-digest', 'Not recorded yet'],
  ] as const)('does the same for %s', async (_, person, failing, panel, nothing) => {
    const { root } = await open({ person: person as Options['person'], ...failing });

    expect(text(root, `${panel} [role="status"]`)).toContain("This couldn't be loaded.");
    expect(root.querySelector(panel)!.textContent).not.toContain(nothing);
  });

  it('keeps the way to the other projects while the site cannot be read', async () => {
    const { root } = await open({ filledIn: broken });

    expect(text(root, 'app-site-digest')).toContain('2 of 4 open projects need a look');
  });
});
