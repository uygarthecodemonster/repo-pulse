import type { DatabaseSync } from 'node:sqlite';
import type { FeedEntry } from '@repo-pulse/shared';
import { listRuns } from '../github/ci-runs.js';
import { listEvents } from '../github/events.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { buildFeed, type FeedFilter } from './feed.js';
import { cachedViewer } from './overview.js';

/** The most entries one request for the feed can get. */
export const MAX_FEED = 500;

/** The activity feed, from the cache. */
export function loadFeed(db: DatabaseSync, filter: FeedFilter = {}): FeedEntry[] {
  const repo = filter.repo ?? null;
  return buildFeed(
    {
      viewer: cachedViewer(db),
      events: listEvents(db, MAX_FEED * 4, repo),
      runs: listRuns(db, repo),
      pullRequests: listPullRequests(db),
      issues: listIssues(db),
    },
    { ...filter, limit: Math.min(filter.limit ?? 200, MAX_FEED) },
  );
}
