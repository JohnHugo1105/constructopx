import { formatDate } from '../../shared/presentation/business-time';
import { currencySymbol, formatMoney } from '../../shared/presentation/money';
import { ChipTone } from '../../shared/ui/status-chip/status-chip';
import { IconName } from '../../shared/ui/icon/icon';
import {
  ScheduleActivity,
  ScheduleBudgetLine,
  ScheduleCurve,
  ScheduleCurvePoint,
} from './schedule.models';

// Words and drawing positions for what the schedule API sent. Nothing here works out a weight, a percent, a planned value or a slip:
// the server does. This file only turns those figures into sentences, and dates into positions on a drawing.

export interface ActivityStatus {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: IconName;
}

/**
 * The activity's state as a chip: words and an icon, never colour alone. The server decides "behind" and "needs lines"; work whose planned
 * start is still ahead of `today` is not called on track before it begins.
 */
export function activityStatus(activity: ScheduleActivity, today: string): ActivityStatus {
  if (activity.needsLines) return { label: 'No budget lines', tone: 'info', icon: 'info' };
  if (activity.percentCompleteBps === 10_000)
    return { label: 'Done', tone: 'success', icon: 'check-circle' };
  if (activity.isBehind) return { label: 'Behind', tone: 'danger', icon: 'warning' };
  if (activity.plannedStart > today && !activity.percentCompleteBps)
    return { label: 'Not started', tone: 'neutral', icon: 'calendar' };
  return { label: 'On track', tone: 'neutral', icon: 'clock' };
}

/** "3 Dec 2026 to 9 Jan 2027, 38 days", or "3 Dec 2026, 1 day" for a one-day activity. */
export function datesText(activity: ScheduleActivity): string {
  const days = `${activity.plannedDays} ${activity.plannedDays === 1 ? 'day' : 'days'}`;
  return activity.plannedStart === activity.plannedFinish
    ? `${formatDate(activity.plannedStart)}, ${days}`
    : `${formatDate(activity.plannedStart)} to ${formatDate(activity.plannedFinish)}, ${days}`;
}

/** How the planned finish stands against the baseline; empty without a baseline. */
export function slipText(slipDays: number | null): string {
  if (slipDays === null) return '';
  if (slipDays === 0) return 'Finishes on its baseline date';
  const days = Math.abs(slipDays);
  const unit = days === 1 ? 'day' : 'days';
  return slipDays > 0
    ? `Finishes ${days} ${unit} later than the baseline`
    : `Finishes ${days} ${unit} earlier than the baseline`;
}

/** "2 of 5 activities are behind" or empty when none is. */
export function behindText(activities: readonly ScheduleActivity[]): string {
  const behind = activities.filter((activity) => activity.isBehind).length;
  if (behind === 0) return '';
  const of = activities.length;
  return behind === 1
    ? `1 of ${of} ${of === 1 ? 'activity is' : 'activities is'} behind`
    : `${behind} of ${of} activities are behind`;
}

/** "Footings and 2 more", or "No budget lines linked". */
export function linesText(
  activity: ScheduleActivity,
  lines: ReadonlyMap<string, ScheduleBudgetLine>,
): string {
  const names = activity.budgetLineIds
    .map((id) => lines.get(id)?.description)
    .filter((name): name is string => !!name);
  if (names.length === 0) return 'No budget lines linked';
  return names.length === 1 ? names[0]! : `${names[0]} and ${names.length - 1} more`;
}

// ---- The timeline: positions on a date axis ------------------------------------------------------------------------------

const DAY_MS = 86_400_000;

/** A business date ("2026-11-02") as a day number, for positions only. */
export function dayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Math.round(Date.UTC(year!, (month ?? 1) - 1, day ?? 1) / DAY_MS);
}

export interface TimelineSpan {
  readonly first: number;
  /** The day after the last finish, so a one-day activity on the last day still has width. */
  readonly end: number;
}

/** The days the timeline covers: every planned and baseline date. Null without activities. */
export function timelineSpan(activities: readonly ScheduleActivity[]): TimelineSpan | null {
  if (activities.length === 0) return null;
  const starts = activities.flatMap((activity) => [
    activity.plannedStart,
    activity.baselineStart ?? activity.plannedStart,
  ]);
  const finishes = activities.flatMap((activity) => [
    activity.plannedFinish,
    activity.baselineFinish ?? activity.plannedFinish,
  ]);
  return {
    first: Math.min(...starts.map(dayNumber)),
    end: Math.max(...finishes.map(dayNumber)) + 1,
  };
}

export interface BarPosition {
  /** Percent of the track's width. */
  readonly left: number;
  readonly width: number;
}

/** Where a start-to-finish bar sits on the track, in percent; both ends are whole days. */
export function barPosition(start: string, finish: string, span: TimelineSpan): BarPosition {
  const total = Math.max(1, span.end - span.first);
  const left = ((dayNumber(start) - span.first) / total) * 100;
  const width = ((dayNumber(finish) + 1 - dayNumber(start)) / total) * 100;
  return {
    left: clampPercent(left),
    width: Math.max(0.5, Math.min(100 - clampPercent(left), width)),
  };
}

/** Where the end of today sits on the track, or null when today is outside it. */
export function todayPosition(today: string, span: TimelineSpan): number | null {
  const total = Math.max(1, span.end - span.first);
  const at = ((dayNumber(today) + 1 - span.first) / total) * 100;
  return at < 0 || at > 100 ? null : at;
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

/** A name on an axis, placed in percent of its length. */
export interface AxisTick {
  readonly at: number;
  readonly label: string;
}

/** Month names along a date axis: at most `most`, evenly apart, with the year on the first one and wherever it changes. */
export function monthTicks(span: TimelineSpan, most: number): readonly AxisTick[] {
  const monthOf = (day: number) => {
    const date = new Date(day * DAY_MS);
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  };
  const first = monthOf(span.first);
  const months = monthOf(span.end) - first + 1;
  const step = [1, 2, 3, 6, 12, 24].find((size) => months / size <= most) ?? 60;
  const ticks: AxisTick[] = [];
  let year = -1;
  for (let month = first; month <= first + months; month += step) {
    const starts = `${Math.floor(month / 12)}-${(month % 12) + 1}-1`;
    const at = ((dayNumber(starts) - span.first) / Math.max(1, span.end - span.first)) * 100;
    const [, name, named] = formatDate(isoDate(dayNumber(starts))).split(' ');
    const label = Number(named) === year ? name! : `${name} ${named}`;
    // A name that would run past the end of the axis is left out.
    if (at < 0 || at + label.length * 2 > 100) continue;
    year = Number(named);
    ticks.push({ at, label });
  }
  return ticks.length > 0 ? ticks : [{ at: 0, label: formatDate(isoDate(span.first)) }];
}

function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

// ---- The S-curve -----------------------------------------------------------------------------------------------------------

/** The point that stands for today: the one marked today, else the last one with earned value (today after the plan). */
export function currentPoint(curve: ScheduleCurve): ScheduleCurvePoint | null {
  const marked = curve.points.find((point) => point.isToday);
  if (marked) return marked;
  const measured = curve.points.filter((point) => point.earnedMinor !== null);
  return measured.length > 0 ? measured[measured.length - 1]! : null;
}

/** The chart in one or two sentences, for everyone and especially for screen readers. Only the server's figures, in words. */
export function curveSummary(curve: ScheduleCurve, currency: string): string {
  if (curve.points.length === 0) return '';
  const point = currentPoint(curve);
  if (!point)
    return `The schedule starts on ${formatDate(curve.points[0]!.date)}. Nothing is planned before then.`;
  const money = (minor: number | null) => formatMoney(minor ?? 0, currency);
  const by = point.isToday
    ? `By today (${formatDate(point.date)})`
    : `By ${formatDate(point.date)}, the end of the schedule`;
  const baseline =
    point.baselinePlannedMinor === null
      ? ''
      : ` The baseline planned ${money(point.baselinePlannedMinor)} by then.`;
  return `${by}, ${money(point.plannedMinor)} of work was planned, ${money(point.earnedMinor)} was done and ${money(point.actualMinor)} was spent.${baseline}`;
}

export interface CurveSeries {
  readonly key: 'planned' | 'baseline' | 'earned' | 'actual';
  readonly label: string;
  /** The SVG polyline points, on a drawing 1000 wide and 1000 high that is stretched over the plot. */
  readonly points: string;
}

export interface CurveGeometry {
  readonly series: readonly CurveSeries[];
  readonly xTicks: readonly AxisTick[];
  /** Placed from the top of the plot. */
  readonly yTicks: readonly AxisTick[];
  /** Where each of the server's dates sits, in percent of the width. */
  readonly places: readonly number[];
  /** Where today sits, or null when the schedule does not reach it. */
  readonly todayAt: number | null;
  /** The amount at the top of the plot. */
  readonly topMinor: number;
}

const SERIES: readonly {
  readonly key: CurveSeries['key'];
  readonly label: string;
  readonly read: (point: ScheduleCurvePoint) => number | null;
}[] = [
  { key: 'planned', label: 'Planned', read: (point) => point.plannedMinor },
  { key: 'baseline', label: 'Baseline', read: (point) => point.baselinePlannedMinor },
  { key: 'actual', label: 'Spent', read: (point) => point.actualMinor },
  { key: 'earned', label: 'Work done', read: (point) => point.earnedMinor },
];

/**
 * Lays the server's points out on the plot: time across (by date, so today between two weekly points sits where it belongs), money up from
 * zero. A series with no value at a point stops there (work done and spending stop at today).
 */
export function curveGeometry(
  curve: ScheduleCurve,
  currency: string,
  months: number,
): CurveGeometry | null {
  if (curve.points.length < 2) return null;
  const first = dayNumber(curve.points[0]!.date);
  const last = dayNumber(curve.points[curve.points.length - 1]!.date);
  const days = Math.max(1, last - first);
  const values = curve.points.flatMap((point) => SERIES.map((series) => series.read(point) ?? 0));
  const topMinor = niceCeiling(Math.max(1, ...values));
  const places = curve.points.map((point) => ((dayNumber(point.date) - first) / days) * 100);
  const round = (value: number) => Math.round(value * 10) / 10;

  const series = SERIES.map((item) => ({
    key: item.key,
    label: item.label,
    points: curve.points
      .map((point, index) => ({ at: places[index]!, value: item.read(point) }))
      .filter((entry): entry is { at: number; value: number } => entry.value !== null)
      .map((entry) => `${round(entry.at * 10)},${round((1 - entry.value / topMinor) * 1000)}`)
      .join(' '),
  })).filter((item) => item.points !== '');
  const today = curve.points.findIndex((point) => point.isToday);

  return {
    series,
    places,
    topMinor,
    todayAt: today < 0 ? null : places[today]!,
    xTicks: monthTicks({ first, end: last }, months),
    yTicks: [1, 0.75, 0.5, 0.25, 0].map((share) => ({
      at: (1 - share) * 100,
      label: compactMoney(topMinor * share, currency),
    })),
  };
}

/** What one line of the chart stands at on the chosen date. */
export interface CurveReading {
  readonly key: CurveSeries['key'];
  readonly label: string;
  readonly text: string;
  /** Percent from the top of the plot; null when there is no figure for that date yet. */
  readonly top: number | null;
}

/** The figures of one of the server's dates, in the order of the legend. */
export function curveReadings(
  curve: ScheduleCurve,
  index: number,
  topMinor: number,
  currency: string,
): readonly CurveReading[] {
  const point = curve.points[index]!;
  return [SERIES[0]!, SERIES[1]!, SERIES[3]!, SERIES[2]!]
    .filter((item) => item.key !== 'baseline' || curve.hasBaseline)
    .map((item) => {
      const value = item.read(point);
      return {
        key: item.key,
        label: item.label,
        text: value === null ? 'Not yet' : formatMoney(value, currency),
        top: value === null ? null : (1 - value / topMinor) * 100,
      };
    });
}

/** A round number at or above the value, so the axis reads ₱2M rather than ₱1,873,412. */
function niceCeiling(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  return (steps.find((step) => step * magnitude >= value) ?? 10) * magnitude;
}

/** "₱2.5M", "₱750K", "₱0" for an axis label. Whole pesos from minor units. */
export function compactMoney(minor: number, currency: string): string {
  const symbol = currencySymbol(currency);
  const whole = minor / 100;
  if (whole >= 1_000_000) return `${symbol}${trim(whole / 1_000_000)}M`;
  if (whole >= 1_000) return `${symbol}${trim(whole / 1_000)}K`;
  return `${symbol}${Math.round(whole)}`;
}

function trim(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}
