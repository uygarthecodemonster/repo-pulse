/**
 * Calendar arithmetic in the user's own time zone. A day is written
 * `YYYY-MM-DD` and is a day on the user's wall calendar, so "this week" and
 * "at 9 in the morning" mean what the user means by them, also across a
 * change to or from summer time.
 */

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

/** The day and the hour of a moment, on the wall clock of a time zone. */
export function localTime(date: Date, timeZone: string): { day: string; hour: number } {
  const parts: Record<string, string> = {};
  for (const part of formatter(timeZone).formatToParts(date)) parts[part.type] = part.value;
  return {
    day: `${parts['year'] ?? ''}-${parts['month'] ?? ''}-${parts['day'] ?? ''}`,
    hour: Number(parts['hour']),
  };
}

/** The day of a moment, on the wall calendar of a time zone. */
export function localDay(date: Date | string, timeZone: string): string {
  return localTime(typeof date === 'string' ? new Date(date) : date, timeZone).day;
}

const DAY = 24 * 60 * 60 * 1000;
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
