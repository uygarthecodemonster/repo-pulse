import type { Stats, WeeklyReview } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { daysAgo, NOW } from '../data/data.test-support.js';
import { saveCommits } from '../github/commit-store.js';
import { appWithData } from './data.test-support.js';

const HARBOR = 'tidewater/harbor-web';

describe('GET /api/v1/stats', () => {
  it('answers with the statistics on the user’s calendar', async () => {
    const { db, get } = appWithData();
    saveCommits(db, [
      { repo: HARBOR, oid: 'c1', at: NOW.toISOString(), additions: 12, deletions: 3 },
      { repo: HARBOR, oid: 'c2', at: daysAgo(379), additions: 1, deletions: 1 },
    ]);
    const response = await get('/api/v1/stats');
    expect(response.status).toBe(200);
    const stats = (await response.json()) as Stats;
    expect(stats.heatmap.total).toBe(1);
    expect(stats.heatmap.days.at(-1)).toEqual({ day: '2026-03-09', commits: 1 });
    expect(stats.lines.added.at(-1)).toBe(12);
    expect(stats.weekly.repos).toEqual([
      { repo: HARBOR, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] },
    ]);
    expect(stats.stars[0]).toMatchObject({ stars: 412 });
  });
});

describe('GET /api/v1/review', () => {
  it('answers with the running week, or an earlier one when asked', async () => {
    const { db, get } = appWithData();
    saveCommits(db, [
      { repo: HARBOR, oid: 'c1', at: NOW.toISOString(), additions: 1, deletions: 1 },
      { repo: HARBOR, oid: 'c2', at: daysAgo(4), additions: 1, deletions: 1 },
    ]);
    const response = await get('/api/v1/review');
    expect(response.status).toBe(200);
    const review = (await response.json()) as WeeklyReview;
    expect(review).toMatchObject({ week: '2026-03-09', ends: '2026-03-15', weeksBack: 0 });
    expect(review.totals.commits).toBe(1);
    expect(review.projects).toEqual([
      { repo: HARBOR, commits: 1, agentHours: 0, merged: 0, missions: 0 },
    ]);
    expect(review.previous.at(-1)).toMatchObject({ week: '2026-03-02', commits: 1 });
    // What needs the user now is sorted into the two lists of the review.
    expect(review.atRisk.map((need) => need.kind)).toEqual(['unpushed']);

    const last = (await (await get('/api/v1/review?back=1')).json()) as WeeklyReview;
    expect(last).toMatchObject({ week: '2026-03-02', weeksBack: 1, totals: { commits: 1 } });
  });

  it('takes anything that is no number of weeks for the running week, and goes no further back than four', async () => {
    const { get } = appWithData();
    const back = async (value: string) =>
      ((await (await get(`/api/v1/review?back=${value}`)).json()) as WeeklyReview).weeksBack;
    expect(await back('x')).toBe(0);
    expect(await back('1.5')).toBe(0);
    expect(await back('-2')).toBe(0);
    expect(await back('40')).toBe(4);
  });
});
