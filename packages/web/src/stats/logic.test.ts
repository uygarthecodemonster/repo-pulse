import { describe, expect, it } from 'vitest';
import {
  busiestHours,
  dayOf,
  heatLayout,
  repoWeeks,
  shortCount,
  spanWords,
  weekStrip,
} from './logic';

/** Days from a Monday on, with these commits. */
const days = (from: string, commits: number[]) => {
  const start = dayOf(from);
  return commits.map((count, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
    return { day, commits: count };
  });
};

describe('heatLayout', () => {
  it('puts each day in the column of its week and the row of its weekday', () => {
    // Monday 5 January 2026, for two weeks and a day.
    const layout = heatLayout(days('2026-01-05', [1, 0, 0, 0, 0, 0, 2, 0, 3, 0, 0, 0, 0, 0, 4]));
    expect(layout.weeks).toBe(3);
    expect(layout.cells.map((cell) => [cell.week, cell.weekday])).toEqual([
      ...[0, 1, 2, 3, 4, 5, 6].map((weekday) => [0, weekday]),
      ...[0, 1, 2, 3, 4, 5, 6].map((weekday) => [1, weekday]),
      [2, 0],
    ]);
    expect(layout).toMatchObject({
      activeDays: 4,
      commits: 10,
      busiest: { day: '2026-01-19', commits: 4 },
    });
  });

  it('gives a day the level of the quarter it falls in among the days with commits', () => {
    const layout = heatLayout(days('2026-01-05', [0, 1, 2, 3, 4, 5, 6, 7, 8, 40]));
    expect(layout.cells.map((cell) => cell.level)).toEqual([0, 1, 1, 1, 2, 2, 3, 3, 4, 4]);
    // One very busy day does not turn every other day pale.
    expect(heatLayout(days('2026-01-05', [1, 1, 1, 90])).cells.map((cell) => cell.level)).toEqual([
      1, 1, 1, 4,
    ]);
  });

  it('names each month over the first week that begins in it', () => {
    // From Monday 22 December 2025: December has no room for its name, January and February do.
    const layout = heatLayout(
      days(
        '2025-12-22',
        Array.from({ length: 56 }, () => 0),
      ),
    );
    expect(layout.months.map((month) => month.week)).toEqual([2, 6]);
    expect(layout.months).toHaveLength(2);
    // A month that begins in the last column has no room for its name either.
    expect(
      heatLayout(
        days(
          '2026-01-05',
          Array.from({ length: 35 }, () => 0),
        ),
      ).months.map((month) => month.week),
    ).toEqual([0]);
    expect(
      heatLayout(
        days(
          '2026-01-05',
          Array.from({ length: 28 }, () => 0),
        ),
      ).months.map((month) => month.week),
    ).toEqual([0]);
  });

  it('keeps only the last weeks when told to', () => {
    const layout = heatLayout(
      days('2026-01-05', [...Array.from({ length: 21 }, () => 5), 1, 2]),
      2,
    );
    expect(layout.weeks).toBe(2);
    expect(layout.cells[0]).toMatchObject({ day: '2026-01-19', week: 0, weekday: 0 });
    expect(layout.commits).toBe(38);
  });

  it('is empty, without a busiest day, for a year without commits', () => {
    const layout = heatLayout(days('2026-01-05', [0, 0, 0]));
    expect(layout).toMatchObject({ activeDays: 0, commits: 0, busiest: null });
    expect(layout.cells.every((cell) => cell.level === 0)).toBe(true);
    expect(heatLayout([])).toMatchObject({ weeks: 0, cells: [], months: [] });
  });
});

describe('weekStrip', () => {
  it('says for each week whether it had a commit', () => {
    expect(weekStrip(days('2026-01-05', [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2]))).toEqual([
      { week: '2026-01-05', active: true },
      { week: '2026-01-12', active: false },
      { week: '2026-01-19', active: true },
    ]);
  });
});

describe('repoWeeks', () => {
  it('names the rows, drops the empty ones, and finds the week all rows are drawn against', () => {
    const { rows, top, total } = repoWeeks({
      weeks: ['2026-01-05', '2026-01-12'],
      repos: [
        { repo: 'tidewater/harbor-web', counts: [5, 18] },
        { repo: 'rowan-vale/tinycron', counts: [0, 0] },
        { repo: '', counts: [7, 2] },
      ],
    });
    expect(rows.map((row) => [row.name, row.total])).toEqual([
      ['harbor-web', 23],
      ['Everything else', 9],
    ]);
    expect([top, total]).toEqual([18, 32]);
  });

  it('never divides by nothing', () => {
    expect(repoWeeks({ weeks: [], repos: [] })).toEqual({ rows: [], top: 1, total: 0 });
  });
});

describe('busiestHours', () => {
  const at = (entries: Record<number, number>) =>
    Array.from({ length: 24 }, (_, hour) => entries[hour] ?? 0);

  it('finds the three hours in a row with the most commits', () => {
    expect(busiestHours(at({ 9: 10, 10: 30, 11: 20, 15: 25 }))).toEqual({
      from: 9,
      words: 'between 09:00 and 12:00',
      share: 60 / 85,
    });
  });

  it('looks across midnight', () => {
    expect(busiestHours(at({ 23: 5, 0: 5, 1: 2, 12: 3 }))?.words).toBe('between 23:00 and 02:00');
    expect(busiestHours(at({ 21: 1, 22: 1, 23: 9 }))?.words).toBe('between 21:00 and 00:00');
  });

  it('is nothing without commits', () => {
    expect(busiestHours(at({}))).toBeNull();
  });
});

describe('spanWords', () => {
  it('uses the two largest units that fit', () => {
    expect(spanWords(0.25)).toBe('15 minutes');
    expect(spanWords(0.001)).toBe('1 minute');
    expect(spanWords(1)).toBe('1 hour');
    expect(spanWords(18.4)).toBe('18 hours');
    expect(spanWords(24)).toBe('1 day');
    expect(spanWords(38.5)).toBe('1 day 15 hours');
    expect(spanWords(100)).toBe('4 days 4 hours');
    expect(spanWords(200)).toBe('8 days');
    expect(spanWords(24 * 21)).toBe('3 weeks');
  });
});

describe('shortCount', () => {
  it('shortens thousands', () => {
    expect([0, 950, 1000, 1234, 9960, 12_400, 48_000].map(shortCount)).toEqual([
      '0',
      '950',
      '1k',
      '1.2k',
      '10k',
      '12k',
      '48k',
    ]);
  });
});
