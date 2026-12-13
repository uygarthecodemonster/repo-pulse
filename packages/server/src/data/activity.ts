import type { DatabaseSync } from 'node:sqlite';
import type { FeedEntry } from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { listSessionFolders } from '../claude/session-store.js';
import { listMarks } from '../conductor/marks.js';
import { listMissionTimes } from '../conductor/store.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { latestCommits } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { knownRepos } from './agent-sessions.js';
import { buildFeed, type FeedFilter } from './feed.js';
import { lastActivity, type LastActivity, type MissionsBy } from './last-activity.js';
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

/**
 * What the user last did in each project, from all the cache keeps: a
 * year of commits and sessions, the week of hook events, the missions
 * the cache still keeps (ended ones for 400 days, ones Conductor stopped
 * listing for 30), and the pull requests. Only the latest commit of each
 * repository and the folder each session was last in are read, not the
 * commits and sessions themselves.
 */
export function loadLastActivity(
  db: DatabaseSync,
  options: { missionsBy: MissionsBy },
): Map<string, LastActivity> {
  const clones = listClones(db);
  // The latest hook event of every session, so that one with no transcript
  // yet counts too; for the others the latest of the two times wins.
  const heard = listAgentEvents(db).map(({ session, cwd, at }) => ({
    id: session,
    cwd,
    lastAt: at,
  }));
  return lastActivity(
    {
      commits: latestCommits(db),
      clones,
      repos: knownRepos(listRepos(db), clones),
      marks: listMarks(db),
      sessions: [...listSessionFolders(db, new Date(0)), ...heard],
      missions: listMissionTimes(db),
      pullRequests: listPullRequests(db),
    },
    options,
  );
}
