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
