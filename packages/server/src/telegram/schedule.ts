import { mondayOf } from '../data/calendar.js';

/** A moment on the wall clock of a time zone. */
export interface Clock {
  /** The day, as `YYYY-MM-DD`. */
  day: string;
  /** Minutes since midnight. */
  minutes: number;
  sunday: boolean;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The day and the time of a moment, on the wall clock of a time zone. */
export function clockOf(date: Date, timeZone: string): Clock {
  let format = formatters.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, format);
  }
  const parts: Record<string, string> = {};
  for (const part of format.formatToParts(date)) parts[part.type] = part.value;
  return {
    day: `${parts['year'] ?? ''}-${parts['month'] ?? ''}-${parts['day'] ?? ''}`,
    minutes: Number(parts['hour']) * 60 + Number(parts['minute']),
    sunday: parts['weekday'] === 'Sun',
  };
}

/** A time of day as it is written in the configuration, `HH:MM`, in minutes since midnight. */
export function minutesOf(time: string): number {
  const [hour, minute] = time.split(':');
  return Number(hour) * 60 + Number(minute);
}

/**
 * How long after its time the digest is still sent. A machine that is
 * switched on a little late still gets its morning digest; one that is
 * switched on in the afternoon does not get a morning's news then.
 */
export const DIGEST_WINDOW_MINUTES = 4 * 60;

/** Whether the digest of today is to be sent now: its time has come, not long ago, and today's has not gone out. */
export function digestDue(clock: Clock, time: string, sentDay: unknown): boolean {
  const from = minutesOf(time);
  return (
    sentDay !== clock.day && clock.minutes >= from && clock.minutes < from + DIGEST_WINDOW_MINUTES
  );
}

/** Whether the weekly message is to be sent now: it is Sunday, its time has come, and this week's has not gone out. */
export function weeklyDue(clock: Clock, time: string, sentWeek: unknown): boolean {
  return clock.sunday && clock.minutes >= minutesOf(time) && sentWeek !== mondayOf(clock.day);
}
