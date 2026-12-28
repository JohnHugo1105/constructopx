import { Permission } from '../../core/session/permissions';
import {
  GROUP_HEADINGS,
  WaitingContext,
  WaitingPart,
  rowLink,
  rowQuery,
  seeAllLink,
  totalOf,
  urgentChip,
  waitingParts,
} from './needs-action-presentation';
import { actionGroup, actionRow, everyGroup, warehouseKeeperResult } from './needs-action.fixtures';
import { NeedsActionGroupKey } from './needs-action.models';

const context: WaitingContext = {
  can: () => true,
  currencyCode: 'PHP',
  tomorrow: '2026-11-03',
};
const KEYS = Object.keys(GROUP_HEADINGS) as NeedsActionGroupKey[];
const titles = (part: WaitingPart | undefined) => part?.rows.map((row) => row.title);

describe('waitingParts', () => {
  it('sorts what waits into what to decide, what to do today and what is coming up', () => {
    const parts = waitingParts(everyGroup().groups, context);

    expect(parts.map((part) => part.name)).toEqual(['Decide', 'Do today', 'Coming up']);
    expect(titles(parts[0])).toEqual([
      'Approve order PO-0012, Visayas Steel',
      'Approve change CO-002 Extra footing',
      'Issue the progress bill for ACME Realty',
      'Certify the claim on SC-0004, Masonry Crew',
      'Approve the payroll for 16 Oct - 31 Oct 2026',
    ]);
    // What is late comes first, whatever its kind: the expired bond is work for today.
    expect(titles(parts[1])).toEqual([
      'Collect BILL-0003, ACME Realty',
      'Performance bond PB-14, Metro Surety',
      'Receive PO-0007, Cebu Hardware',
      'Update progress',
      'Record yesterday’s hours',
    ]);
    expect(titles(parts[2])).toEqual(['Set up the contribution and tax tables']);
  });

  it('says for which project, why now and how much', () => {
    const [order] = waitingParts(everyGroup().groups, context)[0]!.rows;

    expect(order).toMatchObject({
      about: 'Riverside Residences. Waiting 3 days',
      amount: '₱1,250,000.00',
      urgent: null,
      act: 'Review',
      link: ['/purchasing/orders', 'po-12'],
    });
    const change = waitingParts(everyGroup().groups, context)[0]!.rows[1]!;
    expect(change.amount).toBe('-₱15,000.00');
  });

  it('shows no amount for a row that came without one', () => {
    const parts = waitingParts(warehouseKeeperResult().groups, context);

    expect(parts.flatMap((part) => part.rows).map((row) => row.amount)).toEqual(['', '']);
  });

  it('brings a task forward the day before it is due, and a document or bond once it is late', () => {
    const partOfTask = (dueDate: string | null, isUrgent = false) =>
      waitingParts([actionGroup('tasks-assigned', [actionRow({ dueDate, isUrgent })])], context)[0]!
        .key;

    expect(partOfTask('2026-11-02')).toBe('today');
    expect(partOfTask('2026-11-03')).toBe('today');
    expect(partOfTask('2026-11-04')).toBe('later');
    expect(partOfTask(null)).toBe('later');
    expect(partOfTask(null, true)).toBe('today');

    const permit = (isUrgent: boolean) =>
      waitingParts(
        [actionGroup('documents-expiring', [actionRow({ isUrgent, dueDate: '2026-11-02' })])],
        context,
      )[0]!;
    expect(permit(true).key).toBe('today');
    expect(permit(false).key).toBe('later');
  });

  it('says how many there are in all when the server lists only the most urgent', () => {
    const parts = waitingParts(everyGroup().groups, context);

    // Neither list on its own page shows exactly these records, so there is no "See all" that would show another number.
    expect(parts[0]!.more).toEqual([
      {
        text: 'Purchase orders waiting for your approval: 12 in total, the most urgent one is listed.',
        link: null,
        queryParams: {},
      },
    ]);
    expect(parts[1]!.more.map((more) => more.text)).toEqual([
      'Deliveries due or late: 11 in total, the most urgent one is listed.',
    ]);
    expect(parts[2]!.more).toEqual([]);
  });

  it('counts the ones it does not list under the last one it does, where the rest would follow', () => {
    // Three tasks: one overdue, two due later. The server stopped at three of eleven.
    const tasks = [
      actionRow({ id: 'a', isUrgent: true, dueDate: '2026-11-01' }),
      actionRow({ id: 'b', dueDate: '2026-11-20' }),
      actionRow({ id: 'c', dueDate: '2026-11-24' }),
    ];
    const parts = waitingParts([actionGroup('tasks-assigned', tasks, 11)], context);

    expect(parts.map((part) => [part.key, part.rows.length, part.more.length])).toEqual([
      ['today', 1, 0],
      ['later', 2, 1],
    ]);
    expect(parts[1]!.more[0]!.text).toContain('11 in total, the 3 most urgent are listed.');
  });

  it('leaves out the parts with nothing in them', () => {
    expect(
      waitingParts([actionGroup('bills-to-issue', []), actionGroup('tasks-assigned', [])], context),
    ).toEqual([]);
  });

  it('has words, an icon and a page for every kind the server knows', () => {
    for (const key of KEYS) {
      const [part] = waitingParts([actionGroup(key, [actionRow({ isUrgent: true })])], context);
      const [row] = part!.rows;
      expect(row!.title).not.toBe('');
      expect(row!.act).not.toBe('');
      expect(row!.link.length).toBeGreaterThan(0);
      expect(urgentChip(key).label).not.toBe('');
      expect(seeAllLink(key, context)).toBeNull();
    }
  });
});

describe('where a row leads', () => {
  const at = (key: NeedsActionGroupKey, can: WaitingContext['can'] = () => true) =>
    rowLink(key, actionRow({ id: 'record-1', parentId: 'parent-1', projectId: 'project-1' }), {
      can,
    }).join('/');

  it('opens the page where the thing is decided', () => {
    expect(Object.fromEntries(KEYS.map((key) => [key, at(key)]))).toEqual({
      'purchase-orders-to-approve': '/purchasing/orders/record-1',
      'change-orders-to-approve': '/projects/project-1/changes',
      'bills-to-issue': '/billing/bills/record-1',
      'claims-to-certify': '/subcontracts/parent-1',
      'payroll-to-approve': '/payroll/record-1',
      'bills-to-chase': '/billing/bills/record-1',
      'deliveries-expected': '/purchasing/orders/record-1',
      'bonds-to-attend': '/bonds/record-1',
      'progress-not-updated': '/projects/record-1/progress',
      'attendance-not-recorded': '/projects/record-1/team',
      'statutory-needs-setup': '/payroll/statutory',
      'tasks-assigned': '/tasks/record-1',
      'diary-not-written': '/projects/record-1/diary',
      'documents-expiring': '/projects/project-1/documents',
      'activities-behind': '/projects/record-1/progress',
      'time-clock-to-review': '/time-clock/record-1',
    });
  });

  it('opens a delivery on the page without prices for someone who may not read purchase orders', () => {
    expect(
      at('deliveries-expected', (permission) => permission !== Permission.purchasingRead),
    ).toBe('/receiving/record-1');
  });

  it('opens a project that is behind on its Schedule view', () => {
    expect(rowQuery('activities-behind')).toEqual({ view: 'schedule' });
    expect(rowQuery('progress-not-updated')).toEqual({});
  });
});

describe('totalOf', () => {
  it('adds up what waits, not what is listed', () => {
    // 12 orders and 11 deliveries, and one in each of the other nine groups.
    expect(totalOf(everyGroup().groups)).toBe(32);
    expect(totalOf([])).toBe(0);
  });
});
