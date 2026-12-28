import { TimeClockDayRow } from './timeclock.models';

/** "06:55" as hours since midnight, 6.92; null for no time. */
function hoursOf(localTime: string | null): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(localTime ?? '');
  return match ? Number(match[1]) + Number(match[2]) / 60 : null;
}

function hourName(hour: number): string {
  const clock = hour % 24;
  if (clock === 0) return '12 midnight';
  if (clock === 12) return '12 noon';
  return clock < 12 ? `${clock} am` : `${clock - 12} pm`;
}

export interface DayBar {
  readonly row: TimeClockDayRow;
  /** Where the bar starts and how long it is, in percent of the scale; null when there is no scan to draw. */
  readonly bar: {
    readonly left: number;
    readonly width: number;
    /** One of the two times is missing, so the bar runs to the end of the scale and is hatched. */
    readonly open: boolean;
  } | null;
}

export interface DayChart {
  readonly bars: readonly DayBar[];
  readonly labels: readonly {
    readonly at: number;
    readonly text: string;
    readonly minor: boolean;
  }[];
}

/**
 * A day of scans as bars on one scale: 6 am to 6 pm, or as far as the scans go. A time out earlier than the time in belongs to the next
 * morning (a night shift).
 */
export function dayChart(rows: readonly TimeClockDayRow[]): DayChart {
  const spans = rows.map((row) => {
    const start = hoursOf(row.firstInLocal);
    const end = hoursOf(row.lastOutLocal);
    return { row, start, end: start !== null && end !== null && end < start ? end + 24 : end };
  });
  const times = spans.flatMap((span) => [span.start, span.end]).filter((time) => time !== null);
  const from = Math.min(6, Math.floor(Math.min(...times, 6) / 3) * 3);
  const to = Math.max(18, Math.ceil(Math.max(...times, 18) / 3) * 3);
  const at = (hour: number) => ((hour - from) / (to - from)) * 100;

  const step = to - from > 12 ? 6 : 3;
  const labels = [];
  for (let hour = from; hour <= to; hour += step)
    labels.push({ at: at(hour), text: hourName(hour), minor: ((hour - from) / step) % 2 === 1 });

  return {
    labels,
    bars: spans.map(({ row, start, end }) => {
      if (start === null && end === null) return { row, bar: null };
      const left = start === null ? 0 : at(start);
      const right = end === null ? 100 : at(end);
      return { row, bar: { left, width: right - left, open: start === null || end === null } };
    }),
  };
}
