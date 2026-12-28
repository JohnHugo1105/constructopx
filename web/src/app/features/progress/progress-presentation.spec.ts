import {
  costIndexSentence,
  finishChange,
  scheduleSentence,
  spentForWorth,
  standingRows,
  standingRuler,
  wholePercent,
} from './progress-presentation';
import { earnedValueFixture } from './testing/progress-fixtures';

describe('wholePercent', () => {
  it('rounds basis points to a whole percent, without calling started work nothing or unfinished work done', () => {
    expect(wholePercent(4706)).toBe('47%');
    expect(wholePercent(10000)).toBe('100%');
    expect(wholePercent(49)).toBe('under 1%');
    expect(wholePercent(9960)).toBe('99%');
    expect(wholePercent(0)).toBe('0%');
    expect(wholePercent(null)).toBe('');
  });
});

describe('standingRows', () => {
  const rows = (value = earnedValueFixture(), saved = null as ReturnType<typeof earnedValueFixture> | null) =>
    standingRows(value, saved, 'PHP');

  it('gives the four figures an update is judged by', () => {
    expect(rows()).toEqual([
      { name: 'Likely finish', text: '₱850,000.00', was: '' },
      { name: 'Against the budget', text: '₱850,000.00 under', was: '' },
      { name: 'Work done', text: '47%', was: '' },
      { name: 'Margin you keep', text: '₱2,150,000.00', was: '' },
    ]);
  });

  it('says over and on budget in words, and leaves out what is not known', () => {
    const over = rows(
      earnedValueFixture({
        forecastVarianceMinor: -336000000,
        percentCompleteBps: null,
        forecastMarginMinor: null,
      }),
    );

    expect(over.map((row) => row.name)).toEqual(['Likely finish', 'Against the budget']);
    expect(over[1]!.text).toBe('₱3,360,000.00 over');
    expect(rows(earnedValueFixture({ forecastVarianceMinor: 0 }))[1]!.text).toBe('On budget');
  });

  it('shows what each figure was while unsaved changes move it, and only for the ones that move', () => {
    const tried = earnedValueFixture({ forecastMinor: 80000000, forecastVarianceMinor: 90000000 });

    expect(rows(tried, earnedValueFixture()).map((row) => row.was)).toEqual([
      '₱850,000.00',
      '₱850,000.00 under',
      '',
      '',
    ]);
  });
});

describe('finishChange', () => {
  it('says what unsaved changes do to the finish', () => {
    const saved = earnedValueFixture();
    const at = (forecastMinor: number) => finishChange(earnedValueFixture({ forecastMinor }), saved, 'PHP');

    expect(at(80000000)).toBe('₱50K less than before these changes.');
    expect(at(90000000)).toBe('₱50K more than before these changes.');
    expect(at(85000000)).toBe('The likely finish stays the same.');
  });
});

describe('standingRuler', () => {
  it('draws the same ruler as the overview, without orders the progress report does not know', () => {
    const ruler = standingRuler(earnedValueFixture(), 'IncludingVat', 'PHP')!;

    expect(ruler.marks.map((mark) => mark.name)).toEqual(['Budget', 'Likely finish', 'Contract price']);
    expect(ruler.distance?.text).toBe('₱850K under');
    expect(ruler.parts.map((part) => part.name)).not.toContain('Ordered, not billed');
  });

  it('measures against no price, and tells no margin, for a contract price of zero', () => {
    const value = earnedValueFixture({ contractPriceMinor: 0, forecastMarginMinor: -85000000 });

    expect(standingRuler(value, 'IncludingVat', 'PHP')!.marks.map((mark) => mark.name)).toEqual([
      'Budget',
      'Likely finish',
    ]);
    expect(standingRows(value, null, 'PHP').map((row) => row.name)).not.toContain('Margin you keep');
  });
});

describe('spentForWorth', () => {
  it('states what was spent for what the work is worth, with a warning when it cost more', () => {
    const good = spentForWorth(earnedValueFixture({ spentMinor: 40000000, earnedMinor: 80000000 }), 'PHP');
    expect(good).toEqual({ text: 'Spent ₱400,000.00 for work worth ₱800,000.00', tone: 'good' });

    const bad = spentForWorth(earnedValueFixture({ spentMinor: 45000000, earnedMinor: 40000000 }), 'PHP');
    expect(bad.tone).toBe('warning');
  });
});

describe('costIndexSentence', () => {
  it('says how many centavos each peso spent is earning', () => {
    expect(costIndexSentence(9300, 1)).toEqual({
      text: 'Each peso spent is earning 93 centavos of work.',
      tone: 'warning',
    });
    expect(costIndexSentence(100, 1)?.text).toBe('Each peso spent is earning 1 centavo of work.');
  });

  it('counts in pesos once each peso earns more than a peso', () => {
    expect(costIndexSentence(12500, 1)).toEqual({ text: 'Each peso spent is earning ₱1.25 of work.', tone: 'good' });
    expect(costIndexSentence(10000, 1)?.tone).toBe('good');
  });

  it('says so when money is spent and no work is recorded, and says nothing when nothing is spent', () => {
    expect(costIndexSentence(0, 500)?.text).toBe('Money has been spent, but no work is recorded against it yet.');
    expect(costIndexSentence(null, 0)).toBeNull();
  });
});

describe('scheduleSentence', () => {
  it('says ahead, on or behind the plan for today', () => {
    expect(scheduleSentence(13333)).toEqual({
      text: 'Ahead of schedule: the work done is 133% of what was planned by today.',
      tone: 'good',
    });
    expect(scheduleSentence(7900)).toEqual({
      text: 'Behind schedule: the work done is 79% of what was planned by today.',
      tone: 'warning',
    });
    expect(scheduleSentence(10000)?.text).toBe('On schedule: the work done matches the plan for today.');
  });

  it('says nothing without a schedule to measure against', () => {
    expect(scheduleSentence(null)).toBeNull();
  });

  it('says the plan is the schedule when the planned value follows the project schedule', () => {
    expect(scheduleSentence(7900, 'Schedule')?.text).toBe(
      'Behind schedule: the work done is 79% of what the schedule planned by today.',
    );
    expect(scheduleSentence(10000, 'Schedule')?.text).toBe(
      'On schedule: the work done matches what the schedule planned for today.',
    );
    expect(scheduleSentence(13333, 'ProjectDates')?.text).toBe(
      'Ahead of schedule: the work done is 133% of what was planned by today.',
    );
  });
});
