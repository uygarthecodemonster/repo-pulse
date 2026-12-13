import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  daysFrom,
  localDay,
  localTime,
  mondayOf,
  systemTimeZone,
  weekday,
} from './calendar.js';

describe('localTime', () => {
  it('gives the day and hour on the wall clock of a time zone', () => {
    const moment = new Date('2026-03-09T23:30:00Z');
    expect(localTime(moment, 'UTC')).toEqual({ day: '2026-03-09', hour: 23 });
    expect(localTime(moment, 'Europe/Amsterdam')).toEqual({ day: '2026-03-10', hour: 0 });
    expect(localTime(moment, 'America/Los_Angeles')).toEqual({ day: '2026-03-09', hour: 16 });
    expect(localDay('2026-03-09T23:30:00Z', 'Asia/Tokyo')).toBe('2026-03-10');
  });

  it('follows summer time', () => {
    expect(localTime(new Date('2026-01-15T12:00:00Z'), 'Europe/Amsterdam').hour).toBe(13);
    expect(localTime(new Date('2026-07-15T12:00:00Z'), 'Europe/Amsterdam').hour).toBe(14);
  });

  it('writes midnight as hour 0', () => {
    expect(localTime(new Date('2026-03-09T00:00:00Z'), 'UTC')).toEqual({
      day: '2026-03-09',
      hour: 0,
    });
  });

  it('agrees with the calendar at every hour of two years, in zones of every kind', () => {
    // Whole hours, half hours, three quarters, a half-hour summer time, the far side of the date line,
    // and a zone that skipped a day when it crossed the line at the end of 2011.
    const zones = [
      'UTC',
      'Europe/Amsterdam',
      'America/New_York',
      'America/St_Johns',
      'Asia/Kolkata',
      'Asia/Kathmandu',
      'Australia/Lord_Howe',
      'Pacific/Chatham',
      'Pacific/Kiritimati',
      'Pacific/Apia',
    ];
    const HOUR = 60 * 60 * 1000;
    for (const timeZone of zones) {
      const calendar = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
      });
      const asked = (date: Date) => {
        const parts: Record<string, string> = {};
        for (const part of calendar.formatToParts(date)) parts[part.type] = part.value;
        return {
          day: `${parts['year'] ?? ''}-${parts['month'] ?? ''}-${parts['day'] ?? ''}`,
          hour: Number(parts['hour']),
        };
      };
      const wrong: string[] = [];
      for (const start of [Date.UTC(2011, 0, 1), Date.UTC(2026, 0, 1)]) {
        // Off the hour on purpose, so that a half-hour offset cannot hide.
        for (let ms = start + 17 * 60_000; ms < start + 366 * 24 * HOUR; ms += HOUR) {
          const date = new Date(ms);
          const fast = localTime(date, timeZone);
          const slow = asked(date);
          if (fast.day !== slow.day || fast.hour !== slow.hour) wrong.push(date.toISOString());
        }
      }
      expect(wrong, timeZone).toEqual([]);
    }
  });

  it('is exact in the minutes around a change of the clocks', () => {
    // Amsterdam, 29 March 2026: 02:00 becomes 03:00 at 01:00 UTC.
    expect(localTime(new Date('2026-03-29T00:59:59Z'), 'Europe/Amsterdam')).toEqual({
      day: '2026-03-29',
      hour: 1,
    });
    expect(localTime(new Date('2026-03-29T01:00:00Z'), 'Europe/Amsterdam')).toEqual({
      day: '2026-03-29',
      hour: 3,
    });
    // And back, 25 October 2026: 03:00 becomes 02:00 at 01:00 UTC.
    expect(localTime(new Date('2026-10-25T00:59:59Z'), 'Europe/Amsterdam').hour).toBe(2);
    expect(localTime(new Date('2026-10-25T01:00:00Z'), 'Europe/Amsterdam').hour).toBe(2);
    expect(localTime(new Date('2026-10-25T02:00:00Z'), 'Europe/Amsterdam').hour).toBe(3);
  });

  it('refuses a moment that is none, as the calendar does', () => {
    expect(() => localTime(new Date('not a date'), 'UTC')).toThrow(RangeError);
  });

  it('takes a year of commits in a blink', () => {
    const started = performance.now();
    const base = Date.UTC(2026, 0, 1);
    for (let index = 0; index < 120_000; index++) {
      localTime(new Date(base + index * 262_800), 'Europe/Amsterdam');
    }
    // Asking the calendar each time takes over a second on a laptop. This takes a few hundredths,
    // and the room is for a busy machine that measures coverage.
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('knows the time zone of this machine', () => {
    expect(localDay(new Date(), systemTimeZone())).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('day arithmetic', () => {
  it('adds and counts days across months, years and leap days', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(addDays('2024-02-27', 3)).toBe('2024-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2025-12-31', '2026-01-02')).toBe(2);
    expect(daysBetween('2026-03-09', '2026-03-02')).toBe(-7);
  });

  it('counts the week from Monday', () => {
    expect(weekday('2026-03-09')).toBe(0);
    expect(weekday('2026-03-15')).toBe(6);
    expect(mondayOf('2026-03-09')).toBe('2026-03-09');
    expect(mondayOf('2026-03-15')).toBe('2026-03-09');
    expect(mondayOf('2026-03-01')).toBe('2026-02-23');
  });

  it('lists the days of a span', () => {
    expect(daysFrom('2026-02-27', '2026-03-02')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    expect(daysFrom('2026-03-02', '2026-03-01')).toEqual([]);
  });
});
