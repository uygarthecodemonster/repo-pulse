import { describe, expect, it } from 'vitest';
import { agents, ago, NOW, session } from './agents.test-support';
import {
  activeWords,
  barWords,
  commitSplit,
  groupSessions,
  hoursWords,
  isEmpty,
  restSummary,
  STATE,
  timelineLayout,
  tokenWords,
} from './logic';

describe('the words of the Agents view', () => {
  it('says how long something was active', () => {
    expect(activeWords(20_000)).toBe('under a minute');
    expect(activeWords(46 * 60_000)).toBe('46 min');
    expect(activeWords(60 * 60_000)).toBe('1 h');
    expect(activeWords(116 * 60_000)).toBe('1 h 56 min');
  });

  it('keeps hours and tokens short', () => {
    expect(hoursWords(0.44)).toBe('0.4');
    expect(hoursWords(16.94)).toBe('16.9');
    expect(hoursWords(120.4)).toBe('120');
    expect(tokenWords(950)).toBe('950');
    expect(tokenWords(48_200)).toBe('48k');
    expect(tokenWords(999_600)).toBe('1M');
    expect(tokenWords(1_250_000)).toBe('1.3M');
  });

  it('has a glyph, a word and a meaning for every state', () => {
    expect(Object.keys(STATE).sort()).toEqual(['done', 'failed', 'unknown', 'waiting', 'working']);
    expect(new Set(Object.values(STATE).map((state) => state.glyph)).size).toBe(5);
    expect(STATE.unknown.meaning).toContain('cannot tell');
  });
});

describe('groupSessions', () => {
  it('puts the waiting first, the working next and the rest after', () => {
    const groups = groupSessions(agents().sessions);
    expect(groups.waiting.map((entry) => entry.id)).toEqual(['asking']);
    expect(groups.working.map((entry) => entry.id)).toEqual(['busy']);
    expect(groups.rest.map((entry) => entry.id)).toEqual(['finished', 'broken', 'quiet']);
    expect(restSummary(groups.rest)).toBe('1 done, 1 failed, 1 unknown');
    expect(restSummary([session(), session({ id: 'two' })])).toBe('2 done');
    expect(restSummary([])).toBe('None in the last seven days');
  });
});

describe('timelineLayout', () => {
  it('places each stretch of work on a line of seven days', () => {
    const layout = timelineLayout(agents().timeline);
    expect(layout.hours).toBe(4);
    expect(layout.rows.map((row) => row.name)).toEqual(['harbor-api', 'scratch']);
    const [first, last] = layout.rows[0]?.bars ?? [];
    // A day in, and two and a half hours wide, of seven days.
    expect(first?.left).toBeCloseTo(100 / 7, 5);
    expect(first?.width).toBeCloseTo((150 / (7 * 24 * 60)) * 100, 5);
    expect((last?.left ?? 0) + (last?.width ?? 0)).toBeCloseTo(
      100 - (120 / (7 * 24 * 60)) * 100,
      5,
    );
  });

  it('marks where each day begins', () => {
    const { days } = timelineLayout(agents().timeline);
    // From Friday afternoon to Friday afternoon: seven midnights.
    expect(days.map((day) => day.label)).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(days[0]?.left).toBeCloseTo((9 / (7 * 24)) * 100, 1);
    expect(days.every((day) => day.left > 0 && day.left < 100)).toBe(true);
  });

  it('says a stretch in words', () => {
    expect(barWords({ from: ago(180), to: ago(120) })).toMatch(/^Fri.* to .*, 1 h$/);
    expect(NOW.getDay()).toBe(5);
  });
});

describe('commitSplit', () => {
  it('adds the weeks up and gives the share', () => {
    expect(commitSplit(agents().weeks)).toEqual({ agent: 15, other: 15, percent: 50 });
    expect(commitSplit([])).toEqual({ agent: 0, other: 0, percent: null });
  });
});

describe('isEmpty', () => {
  it('is true only when there is no session and no hour', () => {
    expect(isEmpty(agents())).toBe(false);
    expect(isEmpty(agents({ sessions: [] }))).toBe(false);
    const quiet = agents().weeks.map((week) => ({ ...week, hours: 0 }));
    expect(isEmpty(agents({ sessions: [], weeks: quiet }))).toBe(true);
  });
});
