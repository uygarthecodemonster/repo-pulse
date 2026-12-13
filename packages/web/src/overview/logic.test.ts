import type { NeedItem, Stats, WeekDay } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import {
  brickDays,
  localDay,
  MAX_BRICKS,
  MOST_STACKED,
  needsBreakdown,
  riverLayout,
  sentence,
  shortName,
  weekTotals,
} from './logic';

const need = (urgency: NeedItem['urgency']) => ({ urgency }) as NeedItem;
const items = (count: number) => Array.from({ length: count }, () => ({})) as never[];

describe('sentence', () => {
  it('leads with what cannot wait', () => {
    expect(
      sentence({
        needs: [need('now'), need('now'), need('soon')],
        moving: items(6),
        done: items(10),
      }),
    ).toEqual({
      needs: { text: "2 things can't wait.", tone: 'now' },
      moving: '6 are moving.',
      done: '10 done this week.',
    });
    expect(sentence({ needs: [need('now')], moving: items(1), done: items(1) })).toMatchObject({
      needs: { text: "1 thing can't wait." },
      moving: '1 is moving.',
      done: '1 done this week.',
    });
  });

  it('counts everything that needs the user when nothing is that urgent', () => {
    expect(sentence({ needs: [need('soon'), need('later')], moving: [], done: [] }).needs).toEqual({
      text: '2 things need you.',
      tone: 'soon',
    });
    expect(sentence({ needs: [need('later')], moving: [], done: [] }).needs.text).toBe(
      '1 thing needs you.',
    );
  });

  it('says so when nothing needs the user, and leaves out the zeros', () => {
    expect(sentence({ needs: [], moving: [], done: [] })).toEqual({
      needs: { text: 'Nothing needs you.', tone: 'clear' },
      moving: null,
      done: null,
    });
  });
});

describe('needsBreakdown', () => {
  it('says what the count is made of, without the levels that are empty', () => {
    expect(needsBreakdown([need('now'), need('soon'), need('soon'), need('later')])).toBe(
      '1 now, 2 soon, 1 can wait',
    );
    expect(needsBreakdown([need('later')])).toBe('1 can wait');
    expect(needsBreakdown([])).toBe('');
  });
});

describe('shortName and localDay', () => {
  it('shows a repository by its name alone', () => {
    expect(shortName('tidewater/harbor-web')).toBe('harbor-web');
    expect(shortName('local:/home/rowan/code/scratch-experiments')).toBe('scratch-experiments');
    expect(shortName('local:C:\\code\\scratch-experiments')).toBe('scratch-experiments');
    expect(shortName('notes')).toBe('notes');
  });

  it('gives the day on the user’s own calendar', () => {
    expect(localDay(new Date(2026, 2, 9, 23, 59))).toBe('2026-03-09');
    expect(localDay(new Date(2026, 11, 1, 0, 0))).toBe('2026-12-01');
  });
});

const day = (date: string, counts: Partial<WeekDay> = {}): WeekDay => ({
  day: date,
  commits: 0,
  merged: 0,
  reviewed: 0,
  resolved: 0,
  released: 0,
  closed: 0,
  mission: 0,
  ...counts,
});
const WEEK = [
  day('2026-03-09', { commits: 5, merged: 1 }),
  day('2026-03-10', { commits: 2, reviewed: 1, resolved: 1, closed: 1 }),
  day('2026-03-11'),
  day('2026-03-12', { commits: 3, merged: 1, released: 1 }),
  day('2026-03-13'),
  day('2026-03-14'),
  day('2026-03-15'),
];

describe('brickDays', () => {
  const days = brickDays(WEEK, '2026-03-12');

  it('stacks what was finished under the commits of the day', () => {
    expect(days[0]?.bricks).toEqual(['merged', 'commit', 'commit', 'commit', 'commit', 'commit']);
    expect(days[1]?.bricks).toEqual(['review', 'cleared', 'cleared', 'commit', 'commit']);
    // A release is drawn round with what was cleared, as the weekly review counts it.
    expect(days[3]?.bricks.slice(0, 2)).toEqual(['merged', 'cleared']);
  });

  it('stacks the missions Conductor finished after the merges, before the reviews', () => {
    const busy = day('2026-03-10', { merged: 1, mission: 2, reviewed: 1, commits: 1 });
    const [stack] = brickDays([busy], '2026-03-12');
    expect(stack?.bricks).toEqual(['merged', 'mission', 'mission', 'review', 'commit']);
    expect(weekTotals([busy]).missions).toBe(2);
  });

  it('marks today, and draws nothing for a quiet day or for the days to come', () => {
    expect(days.map((entry) => entry.label)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
    expect(days.map((entry) => entry.today)).toEqual([
      false,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(days.map((entry) => entry.future)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
    expect(days[2]).toMatchObject({ bricks: [], more: 0, future: false });
  });

  it('keeps a very busy day to a fixed height and says how many commits are not drawn', () => {
    const [busy] = brickDays([day('2026-03-09', { commits: 95, merged: 3 })], '2026-03-09');
    expect(busy?.bricks).toHaveLength(MAX_BRICKS);
    expect(busy?.bricks.filter((kind) => kind === 'merged')).toHaveLength(3);
    expect(busy?.more).toBe(95 - (MAX_BRICKS - 3));
  });
});

describe('weekTotals', () => {
  it('adds the week up by the shapes it is drawn in', () => {
    expect(weekTotals(WEEK)).toEqual({
      merged: 2,
      missions: 0,
      reviews: 1,
      cleared: 2,
      released: 1,
      commits: 10,
    });
  });

  it('counts a release apart from the merges, as the weekly review does', () => {
    const totals = weekTotals(WEEK);
    const bricks = brickDays(WEEK, '2026-03-15').flatMap((entry) => entry.bricks);
    expect(bricks.filter((kind) => kind === 'merged')).toHaveLength(totals.merged);
    expect(bricks.filter((kind) => kind === 'cleared')).toHaveLength(
      totals.cleared + totals.released,
    );
  });
});

describe('riverLayout', () => {
  const days = Array.from(
    { length: 15 },
    (_, index) => `2026-03-${String(index + 1).padStart(2, '0')}`,
  );
  const flat = (value: number) => days.map(() => value);
  const river: Stats['river'] = {
    days,
    bands: [
      { repo: 'tidewater/harbor-api', counts: flat(4) },
      { repo: 'tidewater/harbor-web', counts: flat(2) },
      { repo: 'rowan-vale/atlas-cli', counts: flat(1) },
      { repo: '', counts: flat(1) },
    ],
    merges: [
      { repo: 'tidewater/harbor-api', day: '2026-03-03' },
      { repo: 'tidewater/harbor-api', day: '2026-03-03' },
      { repo: 'tidewater/harbor-web', day: '2026-03-10' },
      { repo: 'tidewater/harbor-web', day: '2025-01-01' },
    ],
  };
  /** The first point of a band's upper edge: where it starts on the left. */
  const startY = (path: string) => Number(/^M[\d.]+ ([\d.]+)/.exec(path)?.[1]);

  it('puts the busiest repository in the middle and everything else at the bottom', () => {
    const layout = riverLayout(river);
    expect(layout.bands.map((band) => [band.name, band.shade])).toEqual([
      ['atlas-cli', 2],
      ['harbor-api', 0],
      ['harbor-web', 1],
      ['Everything else', 3],
    ]);
    const starts = layout.bands.map((band) => startY(band.path));
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(layout.commits).toBe(15 * 8);
    expect(layout.key).toEqual([
      { name: 'harbor-api', shade: 0 },
      { name: 'harbor-web', shade: 1 },
      { name: 'atlas-cli', shade: 2 },
    ]);
    expect(layout.filtered).toBe(false);
  });

  it('is centred on its middle line and stays inside the picture', () => {
    const layout = riverLayout(river);
    const first = startY(layout.bands[0]?.path ?? '');
    // Eight commits a day at full scale: 76 high, around the line at 44.
    expect(first).toBeCloseTo(6, 0);
    for (const band of layout.bands) {
      const ys = [...band.path.matchAll(/ (-?[\d.]+)(?=[CLZ]|$)/g)].map((match) =>
        Number(match[1]),
      );
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(layout.height);
    }
  });

  it('draws a dot for each merge on its day, stacked when a day has several', () => {
    const layout = riverLayout(river);
    expect(layout.mergeCount).toBe(3);
    const [first, second, third] = layout.merges;
    expect(first?.x).toBe(second?.x);
    expect((first?.y ?? 0) - (second?.y ?? 0)).toBe(7);
    expect(third?.x).toBeGreaterThan(first?.x ?? 0);
  });

  it('keeps the dots of a busy day under the river: the further ones share the top place', () => {
    const day = '2026-03-09';
    const layout = riverLayout({
      days: [day],
      bands: [],
      merges: Array.from({ length: 30 }, () => ({ repo: 'a/one', day })),
    });
    expect(layout.mergeCount).toBe(30);
    const heights = [...new Set(layout.merges.map((merge) => merge.y))];
    expect(heights).toHaveLength(MOST_STACKED);
    // The stack stays in the lower half of the picture.
    expect(Math.min(...heights)).toBeGreaterThan(layout.height / 2);
  });

  it('marks each Monday and says how long ago every third one was', () => {
    const layout = riverLayout(river);
    expect(layout.weeks.map((week) => week.label)).toEqual([null, null, 'This week']);
    expect(layout.weeks[0]?.x).toBe(0);

    const twelve = Array.from(
      { length: 80 },
      (_, index) => `day-${String(index).padStart(2, '0')}`,
    );
    const long = riverLayout({ days: twelve, bands: [], merges: [] });
    expect(long.weeks.map((week) => week.label).filter((label) => label !== null)).toEqual([
      '9 weeks ago',
      '6 weeks ago',
      '3 weeks ago',
      'This week',
    ]);
    // The one that stands close before "This week" gives way on a narrow screen.
    expect(long.weeks.filter((week) => week.crowded).map((week) => week.label)).toEqual([
      '3 weeks ago',
    ]);
    expect(layout.weeks.some((week) => week.crowded)).toBe(false);
  });

  it('draws one repository against everything else when the page is filtered', () => {
    const layout = riverLayout(river, 'tidewater/harbor-web');
    expect(layout.bands.map((band) => [band.name, band.shade])).toEqual([
      ['harbor-web', 0],
      ['Everything else', 'rest'],
    ]);
    expect(layout.commits).toBe(30);
    expect(layout.mergeCount).toBe(1);
    expect(layout.key).toEqual([{ name: 'harbor-web', shade: 0 }]);
    expect(layout.filtered).toBe(true);
  });

  it('stays whole when the filtered repository has no band of its own', () => {
    const layout = riverLayout(river, 'rowan-vale/dotfiles');
    expect(layout.filtered).toBe(false);
    expect(layout.bands).toHaveLength(4);
    expect(layout.mergeCount).toBe(0);
  });

  it('draws an empty picture for a year with no commits', () => {
    const layout = riverLayout({ days: ['2026-03-09'], bands: [], merges: [] });
    expect(layout).toMatchObject({ bands: [], merges: [], commits: 0, key: [] });
  });
});
