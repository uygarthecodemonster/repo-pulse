import type { Stats } from '@repo-pulse/shared';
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
