import type { DatabaseSync } from 'node:sqlite';
import { OPEN_MISSION_STATES, type Overview } from '@repo-pulse/shared';
import { findMissions, listCompletedMissions } from '../conductor/store.js';
import { listItemStates } from '../db/item-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listCommits } from '../github/commit-store.js';
import { listEvents } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { withoutAside } from './aside.js';
import { addDays, localDay, mondayOf, systemTimeZone } from './calendar.js';
import { loadLiveConductor } from './conductor.js';
import { buildDone, buildWeek } from './done.js';
import { buildFleet } from './fleet.js';
import { splitHandled } from './handled.js';
import { projectKey } from './last-activity.js';
import { loadAside } from './load-aside.js';
import { buildMoving } from './moving.js';
import { cachedViewer, loadAgentSessions, loadMissionLinks, loadNeeds } from './load-needs.js';
import { listCleared } from './need-log.js';

export { cachedViewer, loadNeeds, loadNeedsList } from './load-needs.js';

export interface OverviewOptions {
  now?: Date;
  timeZone?: string;
  /** Show the three lanes for one repository only. The fleet stays whole. */
  repo?: string | null;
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

  const all = loadNeeds(db, now, timeZone);
  // A project set aside shows only what must not wait, and none of what it hides counts as put away.
  const aside = loadAside(db, now, timeZone, { repos, clones });
  const { shown, hidden } = splitHandled(withoutAside(all, aside), listItemStates(db), now);
  // Built from every need, so that a snoozed item does not reappear as moving.
  const agents = loadAgentSessions(db, now, clones, repos);
  // Conductor's teams move only while what it said is live; what they finished is history.
  const live = loadLiveConductor(db, now);
  const open =
    live === null
      ? []
      : findMissions(db, { states: OPEN_MISSION_STATES }).filter((mission) => !mission.gone);
  const conductor = live === null ? null : { ...live, missions: open };
  const moving = buildMoving({
    pullRequests,
    clones,
    runs,
    needs: all,
    agents,
    missionLinks: loadMissionLinks(db, agents),
    conductor,
    now,
  });
  // Only a team shown at work counts its agents: a held one, or one waiting for the user, is not at work.
  const atWork = new Set(
    moving.filter((item) => item.kind === 'mission-running').map((item) => item.id),
  );
  const working = open.filter((mission) => atWork.has(`mission-running:${mission.id}`));
  const done = buildDone({
    viewer,
    pullRequests,
    issues: listIssues(db),
    events: listEvents(db, 500),
    cleared: listCleared(db, weekStart),
    missions: listCompletedMissions(db, weekStart.toISOString()),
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
    fleet: buildFleet({ repos, clones, needs: shown, moving, missions: working, aside, now }),
    week: buildWeek(doneHere, here(listCommits(db, weekStart)), now, timeZone),
    hidden: here(hidden.map((entry) => entry.need)).length,
    aside:
      repo === null ? aside : aside.filter((entry) => projectKey(entry.repo) === projectKey(repo)),
  };
}
