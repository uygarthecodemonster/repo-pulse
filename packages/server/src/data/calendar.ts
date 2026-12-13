/**
 * Calendar arithmetic in the user's own time zone. A day is written
 * `YYYY-MM-DD` and is a day on the user's wall calendar, so "this week" and
 * "at 9 in the morning" mean what the user means by them, also across a
 * change to or from summer time.
 */

const DAY = 24 * 60 * 60 * 1000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

/** The time zone of the machine repo-pulse runs on. */
export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The day and the hour of a moment as the zone's own calendar gives them. Exact, and slow: tens of microseconds. */
function askCalendar(date: Date, timeZone: string): { day: string; hour: number } {
  const parts: Record<string, string> = {};
  for (const part of formatter(timeZone).formatToParts(date)) parts[part.type] = part.value;
  return {
    day: `${parts['year'] ?? ''}-${parts['month'] ?? ''}-${parts['day'] ?? ''}`,
    hour: Number(parts['hour']),
  };
}

const exactFormatters = new Map<string, Intl.DateTimeFormat>();

/** How far the wall clock of a zone is ahead of UTC at a moment, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  let format = exactFormatters.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    exactFormatters.set(timeZone, format);
  }
  const part: Record<string, number> = {};
  for (const { type, value } of format.formatToParts(new Date(ms))) part[type] = Number(value);
  const wall = Date.UTC(
    part['year'] ?? 0,
    (part['month'] ?? 1) - 1,
    part['day'] ?? 1,
    part['hour'] ?? 0,
    part['minute'] ?? 0,
    part['second'] ?? 0,
  );
  return wall - Math.floor(ms / 1000) * 1000;
}

/** For each zone, by the number of the UTC day: the offset that holds all day, or null when the clocks change in it. */
const steady = new Map<string, Map<number, number | null>>();
/** A day as it is written, by its number since 1970. */
const written = new Map<number, string>();
const HOUR = 60 * 60 * 1000;

/**
 * The day and the hour of a moment, on the wall clock of a time zone.
 *
 * A year of commits is a hundred thousand moments, and asking the calendar
 * about each one takes over a second. The clocks of a zone change on two
 * days a year at most, so for every other day one answer holds: how far
 * the zone is from UTC. That is asked once per day and the rest is
 * arithmetic. On a day when the clocks change, the calendar is asked.
 */
export function localTime(date: Date, timeZone: string): { day: string; hour: number } {
  const ms = date.getTime();
  if (Number.isNaN(ms)) return askCalendar(date, timeZone);
  let days = steady.get(timeZone);
  if (days === undefined) {
    days = new Map();
    steady.set(timeZone, days);
  }
  const index = Math.floor(ms / DAY);
  let offset = days.get(index);
  if (offset === undefined) {
    const atStart = offsetAt(index * DAY, timeZone);
    offset = atStart === offsetAt((index + 1) * DAY - 1000, timeZone) ? atStart : null;
    days.set(index, offset);
  }
  if (offset === null) return askCalendar(date, timeZone);
  const wall = ms + offset;
  const number = Math.floor(wall / DAY);
  let day = written.get(number);
  if (day === undefined) {
    day = new Date(number * DAY).toISOString().slice(0, 10);
    written.set(number, day);
  }
  return { day, hour: Math.floor((wall - number * DAY) / HOUR) };
}

/** The day of a moment, on the wall calendar of a time zone. */
export function localDay(date: Date | string, timeZone: string): string {
  return localTime(typeof date === 'string' ? new Date(date) : date, timeZone).day;
}

const asUtc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The day a number of days after another, or before it when the number is negative. */
export function addDays(day: string, days: number): string {
  return new Date(asUtc(day) + days * DAY).toISOString().slice(0, 10);
}

/** How many days lie between two days, counted from the first to the second. */
export function daysBetween(from: string, to: string): number {
  return Math.round((asUtc(to) - asUtc(from)) / DAY);
}

/** The day of the week, from 0 for Monday to 6 for Sunday. */
export function weekday(day: string): number {
  return (new Date(asUtc(day)).getUTCDay() + 6) % 7;
}

/** The Monday of the week a day is in. */
export function mondayOf(day: string): string {
  return addDays(day, -weekday(day));
}

/** Every day from the first to the last, both included. */
export function daysFrom(first: string, last: string): string[] {
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}
