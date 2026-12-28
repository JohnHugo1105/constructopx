import {
  allowedActions,
  baselineView,
  budgetGoesBy,
  effectRows,
  effectSummary,
  goesBy,
  governmentLimitNotice,
  signedMoney,
  statusLook,
} from './change-order-presentation';
import { baselineFixture, changeOrderFixture } from './change-orders.fixtures';

describe('change order presentation', () => {
  it('writes a change of money with its sign, and no change in words', () => {
    expect(signedMoney(99_999, 'PHP')).toBe('+₱999.99');
    expect(signedMoney(-56_000, 'PHP')).toBe('-₱560.00');
    expect(signedMoney(0, 'PHP')).toBe('No change');
  });

  it('says which way an amount goes in words, so it needs no sign', () => {
    expect(goesBy(99_999, 'PHP')).toBe('goes up by ₱999.99');
    expect(goesBy(-56_000, 'PHP')).toBe('goes down by ₱560.00');
    expect(goesBy(0, 'PHP')).toBe('stays as it is');
  });

  it('says what approving an order does to the budget and to the contract price', () => {
    expect(effectSummary(99_999, 150_000, 'PHP')).toBe(
      'The budget goes up by ₱999.99 and the contract price goes up by ₱1,500.00',
    );
    expect(effectSummary(-56_000, 0, 'PHP')).toBe(
      'The budget goes down by ₱560.00 and the contract price stays as it is',
    );
  });

  /** Approved, so what it changes is in force. */
  const approved = { status: 'Approved', voidedFromStatus: null } as const;

  it('says what a change does to the budget, the price and the margin, the direction in words', () => {
    const order = {
      ...approved,
      budgetEffectGrossMinor: 33_600_000,
      contractPriceDeltaMinor: 26_700_000,
      marginEffectMinor: -6_900_000,
    };

    expect(effectRows(order, true, 'PHP')).toEqual([
      { label: 'Added to the budget', amount: '₱336,000.00', result: false },
      { label: 'Added to the contract price', amount: '₱267,000.00', result: false },
      { label: 'Comes out of your margin', amount: '₱69,000.00', result: true },
    ]);
    expect(
      effectRows(
        {
          ...approved,
          budgetEffectGrossMinor: -56_000,
          contractPriceDeltaMinor: 0,
          marginEffectMinor: 56_000,
        },
        true,
        'PHP',
      ),
    ).toEqual([
      { label: 'Taken off the budget', amount: '₱560.00', result: false },
      { label: 'The contract price', amount: 'No change', result: false },
      { label: 'Added to your margin', amount: '₱560.00', result: true },
    ]);
  });

  it.each([
    [
      'Draft',
      null,
      [
        'Would be added to the budget',
        'Would be taken off the contract price',
        'Would come out of your margin',
      ],
      'would go up by ₱100.00',
    ],
    [
      'Submitted',
      null,
      [
        'Would be added to the budget',
        'Would be taken off the contract price',
        'Would come out of your margin',
      ],
      'would go up by ₱100.00',
    ],
    [
      'Approved',
      null,
      ['Added to the budget', 'Taken off the contract price', 'Comes out of your margin'],
      'goes up by ₱100.00',
    ],
    [
      'Voided',
      'Approved',
      ['Was added to the budget', 'Was taken off the contract price', 'Came out of your margin'],
      'went up by ₱100.00',
    ],
    [
      'Rejected',
      null,
      [
        'Would have been added to the budget',
        'Would have been taken off the contract price',
        'Would have come out of your margin',
      ],
      'would have gone up by ₱100.00',
    ],
    [
      'Voided',
      'Submitted',
      [
        'Would have been added to the budget',
        'Would have been taken off the contract price',
        'Would have come out of your margin',
      ],
      'would have gone up by ₱100.00',
    ],
  ] as const)(
    'never says a change counts while it does not: %s, voided from %s',
    (status, voidedFromStatus, labels, net) => {
      const order = {
        status,
        voidedFromStatus,
        budgetEffectGrossMinor: 11_200,
        budgetEffectNetMinor: 10_000,
        contractPriceDeltaMinor: -5_000,
        marginEffectMinor: -16_200,
      };

      expect(effectRows(order, true, 'PHP').map((row) => row.label)).toEqual(labels);
      expect(budgetGoesBy(order, 'PHP')).toBe(net);
    },
  );

  it('speaks of no margin where there is no contract price to take it from', () => {
    const added = {
      ...approved,
      budgetEffectGrossMinor: 10_000,
      contractPriceDeltaMinor: 0,
      marginEffectMinor: -10_000,
    };

    expect(effectRows(added, false, 'PHP').map((row) => row.label)).toEqual([
      'Added to the budget',
      'The contract price',
    ]);
    // The change itself brings a price.
    expect(
      effectRows(
        { ...added, contractPriceDeltaMinor: 25_000, marginEffectMinor: 15_000 },
        false,
        'PHP',
      ).at(-1),
    ).toEqual({ label: 'Added to your margin', amount: '₱150.00', result: true });
  });

  it('warns in one line only when added work on a government project passes the limit', () => {
    expect(
      governmentLimitNotice({
        applies: true,
        limitMinor: 5_000_000,
        usedMinor: 5_000_100,
        exceeds: true,
      }),
    ).toBe(
      'Added work on this government project passes 10% of the original contract price. Check that the agency has approved it.',
    );
    expect(
      governmentLimitNotice({
        applies: true,
        limitMinor: 5_000_000,
        usedMinor: 5_000_000,
        exceeds: false,
      }),
    ).toBeNull();
    expect(changeOrderFixture().governmentLimit.applies).toBe(false);
    expect(governmentLimitNotice(changeOrderFixture().governmentLimit)).toBeNull();
    expect(governmentLimitNotice(undefined)).toBeNull();
  });

  it('tells a discarded order from a voided one', () => {
    expect(statusLook('Submitted').label).toBe('Waiting for approval');
    expect(statusLook('Voided', 'Approved')).toEqual({
      label: 'Voided',
      tone: 'warning',
      icon: 'restore',
    });
    expect(statusLook('Voided', 'Draft').label).toBe('Discarded');
    expect(statusLook('Voided', 'Submitted').label).toBe('Discarded');
  });

  it('shows the server figures as original, changes and revised, for the budget and the price', () => {
    const view = baselineView(baselineFixture(), 'PHP');

    expect(view.rows).toEqual([
      { label: 'Budget', original: '₱7,120.00', changes: '+₱999.99', revised: '₱8,119.99' },
      {
        label: 'Contract price',
        original: '₱500,000.00',
        changes: '+₱1,500.00',
        revised: '₱501,500.00',
      },
    ]);
    expect(view.sentence).toBe(
      '1 approved change order explains the difference from the original.',
    );
    expect(view.pending).toEqual({
      count: '1 change order waiting for approval',
      effect: ['Budget -₱560.00'],
    });
    expect(view.reconciles).toBe(true);
  });

  it('leaves out the price row when the project has no price, and says when nothing is approved yet', () => {
    const view = baselineView(
      baselineFixture({
        originalContractPriceMinor: null,
        revisedContractPriceMinor: null,
        approvedCount: 0,
        approvedBudgetGrossMinor: 0,
        pendingCount: 0,
      }),
      'PHP',
    );

    expect(view.rows.map((row) => row.label)).toEqual(['Budget']);
    expect(view.sentence).toBe(
      'No change order has been approved yet, so the budget is still the original.',
    );
    expect(view.pending).toBeNull();
  });

  it('offers each step only to the people who may take it and never on an archived project', () => {
    const manager = { manage: true, approve: false };
    const approver = { manage: false, approve: true };

    expect(allowedActions('Draft', manager, false)).toEqual({
      edit: true,
      submit: true,
      approve: false,
      reject: false,
      void: false,
      discard: true,
    });
    expect(allowedActions('Submitted', approver, false)).toMatchObject({
      approve: true,
      reject: true,
      discard: false,
    });
    expect(allowedActions('Submitted', manager, false)).toMatchObject({
      approve: false,
      discard: true,
    });
    expect(allowedActions('Approved', approver, false)).toMatchObject({
      void: true,
      discard: false,
    });
    expect(
      Object.values(allowedActions('Approved', { manage: true, approve: true }, true)),
    ).not.toContain(true);
    expect(
      Object.values(allowedActions('Rejected', { manage: true, approve: true }, false)),
    ).not.toContain(true);
  });
});
