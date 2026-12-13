import type { DatabaseSync } from 'node:sqlite';
import type { WeeklyReview } from '@repo-pulse/shared';
import { listSessions } from '../claude/session-store.js';
import { listMarks } from '../conductor/marks.js';
import { listCompletedMissions } from '../conductor/store.js';
import { listClones } from '../git/clone-store.js';
import { listCommits, listCommitTimes } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { knownRepos } from './agent-sessions.js';
import { cachedViewer, loadNeedsList } from './load-needs.js';
import { listCleared } from './need-log.js';
import { buildReview, COMPARED_WEEKS } from './review.js';
import { activeWeeksFrom } from './stats.js';

const DAY = 24 * 60 * 60 * 1000;

/** One week looked back on, from the cache. */
export function loadReview(
  db: DatabaseSync,
  now: Date,
  timeZone: string,
  weeksBack = 0,
): WeeklyReview {
  // The week, the weeks it is compared with, and a few days so that no time zone cuts the first one off.
  const since = new Date(now.getTime() - ((weeksBack + COMPARED_WEEKS + 1) * 7 + 2) * DAY);
  const clones = listClones(db);
  return buildReview({
    viewer: cachedViewer(db),
    pullRequests: listPullRequests(db),
    issues: listIssues(db),
    events: listEvents(db, 1000),
    cleared: listCleared(db, since),
    missions: listCompletedMissions(db, since.toISOString()),
    commits: listCommits(db, since),
    sessions: listSessions(db, since),
    clones,
    repos: knownRepos(listRepos(db), clones),
    marks: listMarks(db),
    needs: loadNeedsList(db, now, null, timeZone).needs,
    // Not the whole of the statistics for one line of them: only when the year's commits were made.
    activeWeeks: activeWeeksFrom(
      listCommitTimes(db, new Date(now.getTime() - 380 * DAY)),
      now,
      timeZone,
    ),
    now,
    timeZone,
    weeksBack,
  });
}
