import { describe, expect, it } from 'vitest';
import { clockOf, digestDue, minutesOf, weeklyDue } from './schedule.js';

describe('clockOf', () => {
  it('reads a moment on the wall clock of a time zone', () => {
    // A Sunday evening in Amsterdam is still Sunday afternoon in New York, and already Monday in Tokyo.
    const moment = new Date('2026-03-08T19:05:00.000Z');
    expect(clockOf(moment, 'Europe/Amsterdam')).toEqual({
      day: '2026-03-08',
      minutes: 20 * 60 + 5,
      sunday: true,
    });
    expect(clockOf(moment, 'America/New_York')).toEqual({
      day: '2026-03-08',
      minutes: 15 * 60 + 5,
      sunday: true,
    });
    expect(clockOf(moment, 'Asia/Tokyo')).toEqual({
      day: '2026-03-09',
      minutes: 4 * 60 + 5,
      sunday: false,
    });
  });

  it('counts midnight as the start of the day', () => {
    expect(clockOf(new Date('2026-03-09T00:00:00.000Z'), 'UTC')).toEqual({
      day: '2026-03-09',
      minutes: 0,
      sunday: false,
    });
  });
});

describe('minutesOf', () => {
  it('reads a time of day', () => {
    expect([minutesOf('00:00'), minutesOf('08:00'), minutesOf('23:59')]).toEqual([0, 480, 1439]);
  });
});

describe('digestDue', () => {
  const at = (time: string) => ({ day: '2026-03-09', minutes: minutesOf(time), sunday: false });

  it('is due from its time on, for four hours, once a day', () => {
    expect(digestDue(at('07:59'), '08:00', null)).toBe(false);
    expect(digestDue(at('08:00'), '08:00', null)).toBe(true);
    expect(digestDue(at('11:59'), '08:00', '2026-03-08')).toBe(true);
    // A machine switched on in the afternoon gets no morning digest then.
    expect(digestDue(at('12:00'), '08:00', null)).toBe(false);
    expect(digestDue(at('08:30'), '08:00', '2026-03-09')).toBe(false);
  });
});

describe('weeklyDue', () => {
  const sunday = (time: string) => ({ day: '2026-03-15', minutes: minutesOf(time), sunday: true });

  it('is due on Sunday from its time on, once a week', () => {
    expect(weeklyDue(sunday('17:59'), '18:00', null)).toBe(false);
    expect(weeklyDue(sunday('18:00'), '18:00', null)).toBe(true);
    expect(weeklyDue(sunday('23:59'), '18:00', '2026-03-02')).toBe(true);
    expect(weeklyDue(sunday('18:30'), '18:00', '2026-03-09')).toBe(false);
    expect(weeklyDue({ ...sunday('18:30'), day: '2026-03-14', sunday: false }, '18:00', null)).toBe(
      false,
    );
  });
});
