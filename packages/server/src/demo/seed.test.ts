import { describe, expect, it } from 'vitest';
import { loadFeed } from '../data/activity.js';
import { loadStats } from '../data/load-stats.js';
import { loadOverview } from '../data/overview.js';
import { loadRepoRows } from '../data/repos.js';
import { trackNeeds } from '../data/track-needs.js';
import { openDatabase } from '../db/open.js';
import { Bus } from '../sync/bus.js';
import { seedDemo } from './seed.js';

// Thursday afternoon, and the first minutes of a Monday: the demo has to hold up on both.
const THURSDAY = new Date('2026-03-12T15:00:00.000Z');
const MONDAY = new Date('2026-03-09T00:20:00.000Z');

function demo(now: Date) {
  const db = openDatabase(':memory:');
  seedDemo(db, now, 'UTC');
  trackNeeds({ db, bus: new Bus(), now: () => now });
  return db;
}
const count = <T>(items: readonly T[], key: (item: T) => string) =>
  items.reduce<Record<string, number>>(
    (counts, item) => ({ ...counts, [key(item)]: (counts[key(item)] ?? 0) + 1 }),
    {},
  );

describe('seedDemo', () => {
  it('shows every state of work, with a few things that cannot wait', () => {
    const overview = loadOverview(demo(THURSDAY), { now: THURSDAY, timeZone: 'UTC' });
    expect(count(overview.needs, (need) => need.urgency)).toEqual({ now: 2, soon: 8, later: 2 });
    expect(count(overview.needs, (need) => need.kind)).toEqual({
      'review-requested': 3,
      'checks-failing': 1,
      conflict: 1,
      'changes-requested': 1,
      'unanswered-comment': 2,
      unpushed: 1,
      uncommitted: 1,
      'ci-failing': 1,
      'stale-pr': 1,
    });
    expect(count(overview.moving, (item) => item.kind)).toEqual({
      'ci-running': 1,
      'ready-to-merge': 1,
      'in-review': 2,
      draft: 1,
      branch: 1,
    });
    expect(count(overview.done, (item) => item.kind)).toEqual({
      merged: 4,
      reviewed: 2,
      resolved: 2,
      released: 1,
      closed: 1,
    });
    expect(overview.moving.find((item) => item.kind === 'ci-running')?.progress).toBeCloseTo(
      0.5,
      1,
    );
    expect(count(overview.fleet, (tile) => tile.state)).toMatchObject({
      now: 2,
      moving: 1,
      asleep: 1,
    });
    expect(overview.fleet).toHaveLength(16);
    expect(overview.week.reduce((sum, day) => sum + day.commits, 0)).toBeGreaterThan(30);
  });

  it('keeps everything done inside the week, even minutes after it began', () => {
    const overview = loadOverview(demo(MONDAY), { now: MONDAY, timeZone: 'UTC' });
    expect(overview.done).toHaveLength(10);
    expect(overview.week[0]?.merged).toBe(4);
    expect(overview.needs.length).toBeGreaterThan(8);
  });

  it('fills the table, the statistics and the feed', () => {
    const db = demo(THURSDAY);
    const rows = loadRepoRows(db, THURSDAY, 'UTC');
    expect(rows).toHaveLength(16);
    expect(rows.filter((row) => row.local !== null)).toHaveLength(11);
    expect(count(rows, (row) => row.health.grade)).toMatchObject({
      good: expect.any(Number) as number,
      fair: expect.any(Number) as number,
    });

    const stats = loadStats(db, THURSDAY, 'UTC');
    expect(stats.heatmap.total).toBeGreaterThan(800);
    expect(stats.activeWeeks.active).toBeLessThan(stats.activeWeeks.of);
    expect(stats.weekly.repos).toHaveLength(7);
    expect(stats.cycleTime.count).toBeGreaterThan(15);
    expect(stats.reviewTurnaround.count).toBe(2);
    expect(stats.stars.map((entry) => entry.repo)[0]).toBe('fernhill-labs/quillmark');

    const feed = loadFeed(db, { limit: 500 });
    expect(feed.length).toBeGreaterThan(80);
    expect(feed.some((entry) => entry.involvesMe)).toBe(true);
    expect(feed.every((entry) => Date.parse(entry.at) <= THURSDAY.getTime())).toBe(true);
  });

  it('is the same every time', () => {
    const one = loadStats(demo(THURSDAY), THURSDAY, 'UTC');
    const two = loadStats(demo(THURSDAY), THURSDAY, 'UTC');
    expect(two).toEqual(one);
  });

  it('holds nothing but invented names', () => {
    const db = demo(THURSDAY);
    const text = JSON.stringify([
      loadOverview(db, { now: THURSDAY, timeZone: 'UTC' }),
      loadFeed(db, { limit: 500 }),
    ]);
    const owners = new Set(
      [...text.matchAll(/github\.com\/([a-z0-9-]+)\//g)].map((match) => match[1]),
    );
    expect([...owners].sort()).toEqual(['fernhill-labs', 'rowan-vale', 'tidewater']);
  });
});
