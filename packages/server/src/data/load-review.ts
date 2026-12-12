import type { DatabaseSync } from 'node:sqlite';
import type { WeeklyReview } from '@repo-pulse/shared';
import { listSessions } from '../claude/session-store.js';
import { listClones } from '../git/clone-store.js';
import { listCommits } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { cachedViewer, loadNeedsList } from './load-needs.js';
import { loadStats } from './load-stats.js';
import { listCleared } from './need-log.js';
import { buildReview, COMPARED_WEEKS } from './review.js';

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
  return buildReview({
    viewer: cachedViewer(db),
    pullRequests: listPullRequests(db),
    issues: listIssues(db),
    events: listEvents(db, 1000),
    cleared: listCleared(db, since),
    commits: listCommits(db, since),
    sessions: listSessions(db, since),
    clones: listClones(db),
    needs: loadNeedsList(db, now).needs,
    activeWeeks: loadStats(db, now, timeZone).activeWeeks,
    now,
    timeZone,
    weeksBack,
  });
}
