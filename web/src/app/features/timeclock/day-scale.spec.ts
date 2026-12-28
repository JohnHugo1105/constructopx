import { dayChart } from './day-scale';
import { dayRow } from './timeclock.fixtures';

const scans = (firstInLocal: string | null, lastOutLocal: string | null) =>
  dayRow({ firstInLocal, lastOutLocal });

describe('dayChart', () => {
  it('lays a working day on a scale from 6 am to 6 pm', () => {
    const chart = dayChart([scans('07:00', '16:00')]);

    expect(chart.labels.map((label) => label.text)).toEqual([
      '6 am',
      '9 am',
      '12 noon',
      '3 pm',
      '6 pm',
    ]);
    expect(chart.bars[0]!.bar).toEqual({
      left: expect.closeTo(100 / 12, 5),
      width: expect.closeTo(75, 5),
      open: false,
    });
  });

  it('reaches out for people who start earlier or leave later, for everyone on the same scale', () => {
    const chart = dayChart([scans('04:30', '12:00'), scans('09:00', '20:15')]);

    expect(chart.labels.map((label) => label.text)).toEqual(['3 am', '9 am', '3 pm', '9 pm']);
    expect(chart.bars.map((bar) => Math.round(bar.bar!.left))).toEqual([8, 33]);
  });

  it('puts the time out of a night shift on the next morning', () => {
    const chart = dayChart([scans('20:00', '05:00')]);

    expect(chart.labels.at(-1)!.text).toBe('6 am');
    expect(chart.bars[0]!.bar!.open).toBe(false);
    expect(chart.bars[0]!.bar!.width).toBeCloseTo((9 / 24) * 100, 5);
  });

  it('leaves a day with a missing time open to the end of the scale, and one without scans empty', () => {
    const chart = dayChart([scans('12:00', null), scans(null, '12:00'), scans(null, null)]);

    expect(chart.bars[0]!.bar).toEqual({ left: 50, width: 50, open: true });
    expect(chart.bars[1]!.bar).toEqual({ left: 0, width: 50, open: true });
    expect(chart.bars[2]!.bar).toBeNull();
  });
});
