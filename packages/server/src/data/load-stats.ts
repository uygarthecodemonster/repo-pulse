import type { DatabaseSync } from 'node:sqlite';
import type { Stats } from '@repo-pulse/shared';
import { listCommits } from '../github/commit-store.js';
import { listRepos } from '../github/repo-store.js';
import { listPullRequests } from '../github/work-store.js';
import { cachedViewer } from './overview.js';
import { buildStats } from './stats.js';

const DAY = 24 * 60 * 60 * 1000;

/** The statistics, from the cache. */
export function loadStats(db: DatabaseSync, now: Date, timeZone: string): Stats {
  return buildStats({
    viewer: cachedViewer(db),
    // 53 weeks and a few days, so the first week of the year's picture is whole in any time zone.
    commits: listCommits(db, new Date(now.getTime() - 380 * DAY)),
    pullRequests: listPullRequests(db),
    repos: listRepos(db),
    now,
    timeZone,
  });
}
