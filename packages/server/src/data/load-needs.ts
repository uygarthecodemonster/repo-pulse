import type { DatabaseSync } from 'node:sqlite';
import type { NeedItem, NeedsList } from '@repo-pulse/shared';
import { listItemStates } from '../db/item-state.js';
import { readSyncState, VIEWER_KEY } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { splitHandled } from './handled.js';
import { buildNeeds } from './needs.js';

/*
 * What needs the user, read from the cache. It is kept apart from the rest
 * of the overview so that `rp`, which has 150 ms for everything, loads only
 * what a list of needs takes.
 */

/** The login of the signed-in user as last seen by the sync, or null before the first sync. */
export function cachedViewer(db: DatabaseSync): string | null {
  const viewer = readSyncState(db, VIEWER_KEY);
  return typeof viewer === 'string' && viewer !== '' ? viewer : null;
}

/** Everything that needs the user according to the cache, ranked, put-away items included. */
export function loadNeeds(db: DatabaseSync, now: Date): NeedItem[] {
  return buildNeeds({
    viewer: cachedViewer(db),
    pullRequests: listPullRequests(db, { state: 'open' }),
    issues: listIssues(db, { state: 'open' }),
    clones: listClones(db),
    repos: listRepos(db),
    runs: listRuns(db),
    now,
  });
}

/** What needs the user, split into what is shown and what they put away. */
export function loadNeedsList(db: DatabaseSync, now: Date, repo: string | null = null): NeedsList {
  const { shown, hidden } = splitHandled(loadNeeds(db, now), listItemStates(db), now);
  if (repo === null) return { needs: shown, hidden };
  return {
    needs: shown.filter((need) => need.repo === repo),
    hidden: hidden.filter((entry) => entry.need.repo === repo),
  };
}
