import { describe, expect, it } from 'vitest';
import { asideWords, dayAfter, dayWords } from './aside';

describe('the words for a break', () => {
  it('says the last day in short, whatever the clock', () => {
    expect(dayWords('2027-01-12')).toBe('12 Jan');
    expect(dayWords('2026-03-01')).toBe('1 Mar');
    expect(asideWords('2026-12-31')).toBe('Set aside until 31 Dec');
  });

  it('counts days on the calendar of the page, across months and years', () => {
    const evening = new Date(2026, 11, 20, 23, 30);
    expect(dayAfter(evening, 0)).toBe('2026-12-20');
    expect(dayAfter(evening, 14)).toBe('2027-01-03');
    expect(dayAfter(evening, 365)).toBe('2027-12-20');
  });
});
