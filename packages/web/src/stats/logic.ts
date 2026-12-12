import type { Stats } from '@repo-pulse/shared';
import { shortName } from '../overview/logic';

/** A day written as `YYYY-MM-DD`, as a date on the user's calendar. */
export function dayOf(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

const SHORT = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const LONG = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short' });

/** A day as a short date, such as "8 Dec". */
export const shortDay = (day: string) => SHORT.format(dayOf(day));
/** A day in full, such as "Monday, 8 December 2025". */
export const longDay = (day: string) => LONG.format(dayOf(day));

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatCell {
  day: string;
  commits: number;
  level: HeatLevel;
  /** The column: the week, counted from the first one shown. */
  week: number;
  /** The row: 0 for Monday to 6 for Sunday. */
  weekday: number;
}

export interface HeatLayout {
  weeks: number;
  cells: HeatCell[];
  /** The name of each month, over the first week that begins in it. */
  months: { label: string; week: number }[];
  /** Days with at least one commit, among the days shown. */
  activeDays: number;
  commits: number;
  busiest: { day: string; commits: number } | null;
}

/**
 * The year as columns of weeks, Monday on top. A day's level is the quarter
 * it falls in among the days that had commits, so one very busy day does not
 * turn every other day pale.
 */
export function heatLayout(days: Stats['heatmap']['days'], lastWeeks?: number): HeatLayout {
  const all = Math.ceil(days.length / 7);
  const skip = lastWeeks === undefined ? 0 : Math.max(0, all - lastWeeks) * 7;
  const shown = days.slice(skip);
  const active = shown
    .map((day) => day.commits)
    .filter((count) => count > 0)
    .sort((a, b) => a - b);
  const quarter = (share: number) => active[Math.max(0, Math.ceil(active.length * share) - 1)] ?? 0;
  const [low, middle, high] = [quarter(0.25), quarter(0.5), quarter(0.75)];
  const level = (count: number): HeatLevel =>
    count === 0 ? 0 : count <= low ? 1 : count <= middle ? 2 : count <= high ? 3 : 4;

  const cells = shown.map((day, index) => ({
    ...day,
    level: level(day.commits),
    week: Math.floor(index / 7),
    weekday: index % 7,
  }));

  const months: HeatLayout['months'] = [];
  let last = -1;
  for (let week = 0; week * 7 < shown.length; week += 1) {
    const monday = dayOf(shown[week * 7]?.day ?? '');
    if (monday.getMonth() === last) continue;
    last = monday.getMonth();
    // A month that begins in the first column's week has no room for its name before the next one.
    if (week === 0 && monday.getDate() > 14) continue;
    // Nor has one that begins in the last column: its name would leave the picture.
    if (week > 0 && (week + 1) * 7 >= shown.length) continue;
    months.push({ label: MONTH.format(monday), week });
  }

  let busiest: HeatLayout['busiest'] = null;
  for (const day of shown) {
    if (day.commits > (busiest?.commits ?? 0)) busiest = { day: day.day, commits: day.commits };
  }
  return {
    weeks: Math.ceil(shown.length / 7),
    cells,
    months,
    activeDays: active.length,
    commits: active.reduce((sum, count) => sum + count, 0),
    busiest,
  };
}

/** For each week of the year, oldest first: the Monday it began on, and whether it had a commit. */
export function weekStrip(days: Stats['heatmap']['days']): { week: string; active: boolean }[] {
  const weeks: { week: string; active: boolean }[] = [];
  for (let index = 0; index < days.length; index += 7) {
    const week = days.slice(index, index + 7);
    weeks.push({ week: week[0]?.day ?? '', active: week.some((day) => day.commits > 0) });
  }
  return weeks;
}

export interface RepoWeeks {
  repo: string;
  /** The short name, or "Everything else" for the smaller repositories together. */
  name: string;
  counts: number[];
  total: number;
}

/** A row of weekly commits per repository, and the busiest week of any of them, which all rows are drawn against. */
export function repoWeeks(weekly: Stats['weekly']): {
  rows: RepoWeeks[];
  top: number;
  total: number;
} {
  const rows = weekly.repos
    .map((series) => ({
      repo: series.repo,
      name: series.repo === '' ? 'Everything else' : shortName(series.repo),
      counts: series.counts,
      total: series.counts.reduce((sum, count) => sum + count, 0),
    }))
    .filter((row) => row.total > 0);
  return {
    rows,
    top: Math.max(1, ...rows.flatMap((row) => row.counts)),
    total: rows.reduce((sum, row) => sum + row.total, 0),
  };
}

const clock = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`;

/** The three hours in a row with the most commits, as "between 09:00 and 12:00". Null with no commits. */
export function busiestHours(
  hours: readonly number[],
): { from: number; words: string; share: number } | null {
  const total = hours.reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  let best = { from: 0, count: -1 };
  for (let from = 0; from < 24; from += 1) {
    const count = [0, 1, 2].reduce((sum, step) => sum + (hours[(from + step) % 24] ?? 0), 0);
    if (count > best.count) best = { from, count };
  }
  return {
    from: best.from,
    words: `between ${clock(best.from)} and ${clock(best.from + 3)}`,
    share: best.count / total,
  };
}

/** A length of time given in hours, in the two largest units that fit: "5 hours", "1 day 14 hours", "3 weeks". */
export function spanWords(hours: number): string {
  const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? '' : 's'}`;
  if (hours < 1) return unit(Math.max(1, Math.round(hours * 60)), 'minute');
  const whole = Math.round(hours);
  if (whole < 24) return unit(whole, 'hour');
  const [days, rest] = [Math.floor(whole / 24), whole % 24];
  if (days >= 14) return unit(Math.round(whole / 168), 'week');
  return rest === 0 || days >= 7 ? unit(days, 'day') : `${unit(days, 'day')} ${unit(rest, 'hour')}`;
}

/** A large count, short: "950", "1.2k", "48k". */
export function shortCount(count: number): string {
  if (count < 1000) return String(count);
  const thousands = count / 1000;
  return `${thousands < 10 ? thousands.toFixed(1).replace(/\.0$/, '') : Math.round(thousands)}k`;
}
