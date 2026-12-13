import type { DatabaseSync } from 'node:sqlite';
import { listAgentEvents } from '../claude/live-store.js';
import { listSessionFolders } from '../claude/session-store.js';
import { listMarks } from '../conductor/marks.js';
import { listMissionTimes } from '../conductor/store.js';
import { listClones } from '../git/clone-store.js';
import { latestCommits } from '../github/commit-store.js';
import { listRepos } from '../github/repo-store.js';
import { listPullRequests } from '../github/work-store.js';
import { knownRepos } from './agent-sessions.js';
import { lastActivity, type ActivityOptions, type LastActivity } from './last-activity.js';

/*
 * Kept apart from the feed, so that what needs the user, which a project
 * set aside changes, reads it without loading what the feed takes.
 */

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
  options: ActivityOptions,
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
