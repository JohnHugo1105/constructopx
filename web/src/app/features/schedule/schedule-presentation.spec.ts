import {
  activityStatus,
  barPosition,
  behindText,
  compactMoney,
  curveGeometry,
  curveReadings,
  curveSummary,
  datesText,
  linesText,
  monthTicks,
  slipText,
  timelineSpan,
  todayPosition,
} from './schedule-presentation';
import { ScheduleBudgetLine } from './schedule.models';
import {
  FOOTINGS_LINE,
  activityFixture,
  budgetLineFixture,
  curveFixture,
  scheduleFixture,
} from './testing/schedule-fixtures';

describe('activityStatus', () => {
  const today = '2026-11-02';
  const label = (activity: Parameters<typeof activityStatus>[0]) =>
    activityStatus(activity, today).label;

  it('says the state in words with an icon, from the flags the server sent', () => {
    expect(label(activityFixture())).toBe('Done');
    expect(
      activityStatus(activityFixture({ percentCompleteBps: 4000, isBehind: true }), today),
    ).toEqual({
      label: 'Behind',
      tone: 'danger',
      icon: 'warning',
    });
    expect(label(activityFixture({ percentCompleteBps: 0 }))).toBe('On track');
    expect(label(activityFixture({ needsLines: true, percentCompleteBps: null }))).toBe(
      'No budget lines',
    );
  });

  it('never calls an activity done at 99.99%', () => {
    expect(label(activityFixture({ percentCompleteBps: 9999 }))).toBe('On track');
  });

  it('does not call work on track before it begins, unless some of it is done already', () => {
    const later = { plannedStart: '2026-11-15', plannedFinish: '2026-12-15' };

    expect(label(activityFixture({ ...later, percentCompleteBps: 0 }))).toBe('Not started');
    expect(label(activityFixture({ ...later, percentCompleteBps: 500 }))).toBe('On track');
  });
});

describe('words for an activity', () => {
  it('writes the dates with the planned days, and a one-day activity once', () => {
    expect(datesText(activityFixture())).toBe('1 Sep 2026 to 30 Sep 2026, 30 days');
    expect(
      datesText(
        activityFixture({
          plannedStart: '2026-09-01',
          plannedFinish: '2026-09-01',
          plannedDays: 1,
        }),
      ),
    ).toBe('1 Sep 2026, 1 day');
  });

  it('says how the finish stands against the baseline', () => {
    expect(slipText(null)).toBe('');
    expect(slipText(0)).toBe('Finishes on its baseline date');
    expect(slipText(5)).toBe('Finishes 5 days later than the baseline');
    expect(slipText(-1)).toBe('Finishes 1 day earlier than the baseline');
  });

  it('counts the activities the server marked behind', () => {
    expect(behindText(scheduleFixture().activities)).toBe('1 of 3 activities is behind');
    expect(behindText([activityFixture()])).toBe('');
  });

  it('names the first linked line and how many more', () => {
    const lines = new Map<string, ScheduleBudgetLine>([[FOOTINGS_LINE, budgetLineFixture()]]);
    expect(linesText(activityFixture(), lines)).toBe('Footings');
    expect(
      linesText(
        activityFixture({ budgetLineIds: [FOOTINGS_LINE, FOOTINGS_LINE, FOOTINGS_LINE] }),
        lines,
      ),
    ).toBe('Footings and 2 more');
    expect(linesText(activityFixture({ budgetLineIds: [] }), lines)).toBe('No budget lines linked');
  });
});

describe('the timeline', () => {
  it('spans every planned and baseline date, and places bars by whole days', () => {
    const activities = [
      activityFixture({ plannedStart: '2026-09-01', plannedFinish: '2026-09-10' }),
      activityFixture({
        plannedStart: '2026-09-11',
        plannedFinish: '2026-09-20',
        baselineStart: '2026-09-11',
        baselineFinish: '2026-09-30',
      }),
    ];
    const span = timelineSpan(activities)!;
    expect(span.end - span.first).toBe(30);

    const first = barPosition('2026-09-01', '2026-09-10', span);
    expect(first.left).toBe(0);
    expect(first.width).toBeCloseTo(33.33, 1);
    expect(barPosition('2026-09-11', '2026-09-30', span).left).toBeCloseTo(33.33, 1);
    expect(todayPosition('2026-09-15', span)).toBe(50);
    expect(todayPosition('2027-01-01', span)).toBeNull();
    expect(timelineSpan([])).toBeNull();
  });
});

describe('the months under a drawing', () => {
  const span = (first: string, end: string) => ({
    first: Date.parse(first) / 86_400_000,
    end: Date.parse(end) / 86_400_000,
  });

  it('names each month at its first day, with the year once', () => {
    const ticks = monthTicks(span('2026-11-01', '2027-02-01'), 6);

    expect(ticks.map((tick) => tick.label)).toEqual(['Nov 2026', 'Dec', 'Jan 2027']);
    expect(ticks[0]!.at).toBe(0);
    expect(ticks[1]!.at).toBeCloseTo((30 / 92) * 100, 1);
  });

  it('skips months when there is room for only a few', () => {
    const ticks = monthTicks(span('2026-01-01', '2026-12-31'), 4);

    expect(ticks.map((tick) => tick.label)).toEqual(['Jan 2026', 'Apr', 'Jul', 'Oct']);
  });

  it('names the first day when no month begins inside', () => {
    expect(monthTicks(span('2026-11-03', '2026-11-20'), 6)).toEqual([
      { at: 0, label: '3 Nov 2026' },
    ]);
  });
});

describe('the S-curve', () => {
  it('sums up the point for today in words, with the server figures', () => {
    expect(curveSummary(curveFixture(), 'PHP')).toBe(
      'By today (2 Nov 2026), ₱1,300,000.00 of work was planned, ₱1,240,000.00 was done and ₱1,180,000.00 was spent.',
    );
  });

  it('mentions the baseline when there is one, and the start when today is before it', () => {
    const withBaseline = curveFixture({
      hasBaseline: true,
      points: curveFixture().points.map((point) => ({ ...point, baselinePlannedMinor: 100000000 })),
    });
    expect(curveSummary(withBaseline, 'PHP')).toContain(
      'The baseline planned ₱1,000,000.00 by then.',
    );

    const future = curveFixture({
      points: curveFixture().points.map((point) => ({
        ...point,
        isToday: false,
        earnedMinor: null,
        actualMinor: null,
      })),
    });
    expect(curveSummary(future, 'PHP')).toBe(
      'The schedule starts on 1 Sep 2026. Nothing is planned before then.',
    );
  });

  it('draws planned through the end, work done and spending only to today, and a line for today', () => {
    const chart = curveGeometry(curveFixture(), 'PHP', 6)!;
    const pointsOf = (key: string) =>
      chart.series.find((series) => series.key === key)!.points.split(' ');

    expect(pointsOf('planned')).toHaveLength(5);
    expect(pointsOf('earned')).toHaveLength(3);
    expect(pointsOf('actual')).toHaveLength(3);
    expect(chart.series.some((series) => series.key === 'baseline')).toBe(false);
    // 2 Nov is 62 of the 105 days from 1 Sep to 15 Dec.
    expect(chart.todayAt).toBeCloseTo((62 / 105) * 100, 1);
    // Money goes up from zero to a round top: ₱2M here.
    expect(chart.yTicks.map((tick) => tick.label)).toEqual(['₱2M', '₱1.5M', '₱1M', '₱500K', '₱0']);
    expect(chart.xTicks[0]!.label).toBe('Sep 2026');
  });

  it('draws nothing from fewer than two points', () => {
    expect(curveGeometry(curveFixture({ points: [] }), 'PHP', 6)).toBeNull();
  });

  it('reads the figures of one date in the order of the legend, and says when there is none yet', () => {
    const { topMinor } = curveGeometry(curveFixture(), 'PHP', 6)!;

    expect(curveReadings(curveFixture(), 2, topMinor, 'PHP')).toEqual([
      { key: 'planned', label: 'Planned', text: '₱1,300,000.00', top: 35 },
      { key: 'earned', label: 'Work done', text: '₱1,240,000.00', top: 38 },
      { key: 'actual', label: 'Spent', text: '₱1,180,000.00', top: 41 },
    ]);
    expect(curveReadings(curveFixture(), 4, topMinor, 'PHP')[1]).toEqual({
      key: 'earned',
      label: 'Work done',
      text: 'Not yet',
      top: null,
    });
    expect(
      curveReadings(curveFixture({ hasBaseline: true }), 0, topMinor, 'PHP').map(
        (item) => item.key,
      ),
    ).toEqual(['planned', 'baseline', 'earned', 'actual']);
  });

  it('writes axis money short', () => {
    expect(compactMoney(250000000, 'PHP')).toBe('₱2.5M');
    expect(compactMoney(75000000, 'PHP')).toBe('₱750K');
    expect(compactMoney(0, 'PHP')).toBe('₱0');
  });
});
