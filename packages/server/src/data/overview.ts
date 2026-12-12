import type { DatabaseSync } from 'node:sqlite';
import type { NeedItem, NeedsList, Overview } from '@repo-pulse/shared';
import { listItemStates } from '../db/item-state.js';
import { readSyncState } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listCommits } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { addDays, localDay, mondayOf, systemTimeZone } from './calendar.js';
import { buildDone, buildWeek } from './done.js';
import { buildFleet } from './fleet.js';
import { splitHandled } from './handled.js';
import { buildMoving } from './moving.js';
import { listCleared } from './need-log.js';
import { buildNeeds } from './needs.js';

export interface OverviewOptions {
  now?: Date;
  timeZone?: string;
  /** Show the three lanes for one repository only. The fleet stays whole. */
  repo?: string | null;
}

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

/**
 * Builds the overview page from the cache alone. Nothing here waits for the
 * network, which is what lets the page paint at once.
 */
export function loadOverview(
  db: DatabaseSync,
  { now = new Date(), timeZone = systemTimeZone(), repo = null }: OverviewOptions = {},
): Overview {
  const viewer = cachedViewer(db);
  const pullRequests = listPullRequests(db);
  const clones = listClones(db);
  const repos = listRepos(db);
  const runs = listRuns(db);
  const monday = mondayOf(localDay(now, timeZone));
  // A day earlier than Monday, so that no time zone can cut off the start of the week.
  const weekStart = new Date(`${addDays(monday, -1)}T00:00:00Z`);

  const all = loadNeeds(db, now);
  const { shown, hidden } = splitHandled(all, listItemStates(db), now);
  // Built from every need, so that a snoozed item does not reappear as moving.
  const moving = buildMoving({ pullRequests, clones, runs, needs: all, now });
  const done = buildDone({
    viewer,
    pullRequests,
    issues: listIssues(db),
    events: listEvents(db, 500),
    cleared: listCleared(db, weekStart),
    now,
    timeZone,
  });

  const here = <T extends { repo: string }>(items: readonly T[]) =>
    repo === null ? [...items] : items.filter((item) => item.repo === repo);
  const doneHere = here(done);
  return {
    needs: here(shown),
    moving: here(moving),
    done: doneHere,
    fleet: buildFleet({ repos, clones, needs: shown, moving, now }),
    week: buildWeek(doneHere, here(listCommits(db, weekStart)), now, timeZone),
    hidden: here(hidden.map((entry) => entry.need)).length,
  };
}
