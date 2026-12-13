import { describe, expect, it } from 'vitest';
import {
  amount,
  budgetLine,
  clockMoment,
  clockTime,
  duration,
  money,
  reached,
  reachedBudgets,
  reasonWords,
} from './mission-words.js';

const MINUTE = 60_000;

describe('the words for what Conductor says', () => {
  it('gives a time of day on the clock of the zone it is told, never the machine’s', () => {
    expect(clockTime('2026-03-09T13:44:30.000Z', 'UTC')).toBe('13:44');
    expect(clockTime('2026-03-09T13:44:30.000Z', 'Europe/Amsterdam')).toBe('14:44');
    expect(clockTime('2026-07-09T23:05:00.000Z', 'America/New_York')).toBe('19:05');
    expect(clockTime('2026-03-09T00:05:00.000Z', 'UTC')).toBe('00:05');
  });

  it('gives a moment to come with its day once it is not today, on the user’s calendar', () => {
    const now = new Date('2026-12-14T23:50:00.000Z');
    expect(clockMoment('2026-12-14T23:55:00.000Z', now, 'UTC')).toBe('at 23:55');
    expect(clockMoment('2026-12-15T00:05:00.000Z', now, 'UTC')).toBe('tomorrow at 00:05');
    expect(clockMoment('2026-12-16T09:00:00.000Z', now, 'UTC')).toBe('on Wed 16 Dec at 09:00');
    // In Amsterdam it is already the 15th, so the same moment is today there.
    expect(clockMoment('2026-12-15T00:05:00.000Z', now, 'Europe/Amsterdam')).toBe('at 01:05');
  });

  it('counts days on the wall calendar across a change to summer time', () => {
    // Amsterdam moves its clocks forward at 02:00 on Sunday 29 March 2026.
    const now = new Date('2026-03-28T22:30:00.000Z');
    expect(clockMoment('2026-03-29T21:30:00.000Z', now, 'Europe/Amsterdam')).toBe(
      'tomorrow at 23:30',
    );
    expect(clockMoment('2026-03-29T22:30:00.000Z', now, 'Europe/Amsterdam')).toBe(
      'on Mon 30 Mar at 00:30',
    );
  });

  it('says how long, roughly', () => {
    expect(duration(0)).toBe('1 min');
    expect(duration(59 * MINUTE)).toBe('59 min');
    expect(duration(60 * MINUTE)).toBe('1 hour');
    expect(duration(47 * 60 * MINUTE)).toBe('47 hours');
    expect(duration(48 * 60 * MINUTE)).toBe('2 days');
  });

  it('writes money in dollars and large counts short', () => {
    expect(money(2.4)).toBe('$2.40');
    expect(money(1234.5)).toBe('$1,234.50');
    expect(amount(950)).toBe('950');
    expect(amount(9_999)).toBe('9,999');
    expect(amount(340_000)).toBe('340 k');
    expect(amount(1_200_000)).toBe('1.2 M');
    expect(amount(3_000_000)).toBe('3 M');
  });

  it('puts a budget in one line, with its limit when it has one', () => {
    expect(budgetLine('spendUsd', { used: 2.4, limit: 10 }, true)).toBe(
      'Spend $2.40 of $10.00 (estimated)',
    );
    expect(budgetLine('tokens', { used: 1_200_000, limit: null })).toBe('Tokens 1.2 M');
    expect(budgetLine('minutes', { used: 34, limit: 90 })).toBe('Time 34 min of 90 min');
    expect(budgetLine('liveAgents', { used: 6, limit: 8 })).toBe('Live agents 6 of 8');
    expect(budgetLine('depth', { used: 3, limit: 4 })).toBe('Depth 3 of 4');
  });

  it('knows a budget is used up only when it has a limit and reached it', () => {
    expect(reached(null)).toBe(false);
    expect(reached({ used: 5, limit: null })).toBe(false);
    expect(reached({ used: 5, limit: 6 })).toBe(false);
    expect(reached({ used: 6, limit: 6 })).toBe(true);
    expect(
      reachedBudgets({
        spendUsd: { used: 10, limit: 10 },
        tokens: null,
        minutes: null,
        agents: null,
        liveAgents: null,
        depth: { used: 4, limit: 4 },
        spendEstimated: false,
      }),
    ).toEqual(['Spend $10.00 of $10.00', 'Depth 4 of 4']);
  });

  it('puts each reason a mission failed in words', () => {
    expect(reasonWords('lead_failed')).toBe('Its lead failed.');
    expect(reasonWords('budget_cap')).toBe('It ran out of budget.');
    expect(reasonWords('something_new')).toBe('Reason: something_new.');
  });
});
