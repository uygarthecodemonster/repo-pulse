import { describe, expect, it } from 'vitest';
import { age, ageWords, duration, exact, forWords, plural } from './time';

const NOW = new Date('2026-03-12T15:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('age', () => {
  it('uses the largest unit that fits', () => {
    const ages = [
      0,
      59_000,
      MINUTE,
      59 * MINUTE,
      HOUR,
      23 * HOUR,
      DAY,
      13 * DAY,
      14 * DAY,
      400 * DAY,
    ];
    expect(ages.map((ms) => age(ago(ms), NOW))).toEqual([
      'now',
      'now',
      '1m',
      '59m',
      '1h',
      '23h',
      '1d',
      '13d',
      '2w',
      '57w',
    ]);
  });

  it('calls a time in the future now, since clocks disagree', () => {
    expect(age(ago(-5 * MINUTE), NOW)).toBe('now');
  });
});

describe('ageWords and forWords', () => {
  it('say it in words, with the right number', () => {
    expect(ageWords(ago(10_000), NOW)).toBe('just now');
    expect(ageWords(ago(MINUTE), NOW)).toBe('1 minute ago');
    expect(ageWords(ago(3 * HOUR), NOW)).toBe('3 hours ago');
    expect(ageWords(ago(9 * DAY), NOW)).toBe('9 days ago');
    expect(ageWords(ago(21 * DAY), NOW)).toBe('3 weeks ago');
    expect(forWords(ago(10_000), NOW)).toBe('under a minute');
    expect(forWords(ago(DAY), NOW)).toBe('1 day');
    expect(forWords(ago(12 * DAY), NOW)).toBe('12 days');
  });
});

describe('exact', () => {
  it('gives the date and the time', () => {
    const text = exact('2026-03-12T15:00:00.000Z');
    expect(text).toMatch(/2026/);
    expect(text).toMatch(/\d{1,2}[:.]\d{2}/);
  });
});

describe('duration', () => {
  it('uses seconds, then minutes, then hours', () => {
    expect([-3, 0, 45, 60, 372, 3600, 3840].map(duration)).toEqual([
      '0s',
      '0s',
      '45s',
      '1m 0s',
      '6m 12s',
      '1h 0m',
      '1h 4m',
    ]);
  });
});

describe('plural', () => {
  it('picks the noun by the count and groups thousands', () => {
    expect(plural(1, 'commit')).toBe('1 commit');
    expect(plural(0, 'commit')).toBe('0 commits');
    expect(plural(3771, 'commit')).toBe('3,771 commits');
    expect(plural(2, 'branch', 'branches')).toBe('2 branches');
  });
});
