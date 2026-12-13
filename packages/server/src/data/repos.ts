import type { DatabaseSync } from 'node:sqlite';
import type { RepoDetail, RepoRow } from '@repo-pulse/shared';
import { sendTeamLink, workTask } from '../conductor/send-a-team.js';
import { readConfigView } from '../config/view.js';
import { listItemStates } from '../db/item-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listCommits } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { withoutAside } from './aside.js';
import { buildFeed } from './feed.js';
import { loadFindings, loadPreflight } from './findings.js';
import { splitHandled } from './handled.js';
import { loadAside } from './load-aside.js';
import { cloneRepoId } from './needs.js';
import { cachedViewer, loadNeeds, loadOverview } from './overview.js';
import { buildRepoRows } from './repo-rows.js';
import { WEEKS } from './stats.js';

/** How many runs and feed entries the page of one repository gets. */
export const DETAIL_RUNS = 50;
export const DETAIL_FEED = 50;

const DAY = 24 * 60 * 60 * 1000;

/** The rows of the repositories table, from the cache. */
export function loadRepoRows(db: DatabaseSync, now: Date, timeZone: string): RepoRow[] {
  const repos = listRepos(db);
  const clones = listClones(db);
  const aside = loadAside(db, now, timeZone, { repos, clones });
  return buildRepoRows({
    repos,
    clones,
    pullRequests: listPullRequests(db, { state: 'open' }),
    runs: listRuns(db),
    // A week more than the table shows, so no time zone can cut off the first one.
    commits: listCommits(db, new Date(now.getTime() - (WEEKS + 1) * 7 * DAY)),
    needs: splitHandled(withoutAside(loadNeeds(db, now, timeZone), aside), listItemStates(db), now)
      .shown,
    findings: loadFindings(db),
    aside,
    now,
    timeZone,
  });
}

/** Everything the page of one repository shows, or null when the cache does not know it. */
export function loadRepoDetail(
  db: DatabaseSync,
  id: string,
  now: Date,
  timeZone: string,
  /** The table's rows, when the caller has them already. */
  rows: readonly RepoRow[] = loadRepoRows(db, now, timeZone),
): RepoDetail | null {
  const row = rows.find((entry) => entry.id === id);
  if (row === undefined) return null;
  const repos = listRepos(db);
  const repo = repos.find((entry) => entry.id === id);
  const overview = loadOverview(db, { now, timeZone, repo: id });
  const runs = listRuns(db, id);
  return {
    row,
    description: repo?.description ?? null,
    isArchived: repo?.isArchived ?? false,
    needs: overview.needs,
    moving: overview.moving,
    done: overview.done,
    hidden: overview.hidden,
    aside:
      overview.aside[0] === undefined
        ? null
        : { reason: overview.aside[0].reason, until: overview.aside[0].until },
    sendTeam: sendTeamLink(readConfigView(db).conductor.url, repos, id, workTask(row.name)),
    clones: listClones(db).filter((clone) => cloneRepoId(clone) === id),
    preflight: loadPreflight(db, id),
    pullRequests: listPullRequests(db, { state: 'open', repo: id }),
    issues: listIssues(db, { state: 'open', repo: id }),
    runs: runs.slice(0, DETAIL_RUNS),
    feed: buildFeed(
      {
        viewer: cachedViewer(db),
        events: listEvents(db, DETAIL_FEED, id),
        runs,
        pullRequests: listPullRequests(db, { repo: id }),
        issues: listIssues(db, { repo: id }),
      },
      { limit: DETAIL_FEED },
    ),
  };
}
