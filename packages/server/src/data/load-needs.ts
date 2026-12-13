import type { DatabaseSync } from 'node:sqlite';
import {
  OPEN_MISSION_STATES,
  type AgentSession,
  type NeedItem,
  type NeedsList,
  type Repository,
  type TrackedClone,
  type TreeAgent,
} from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { listSessions, listSessionsById } from '../claude/session-store.js';
import { linkOr, PAGES } from '../conductor/links.js';
import { listMarks } from '../conductor/marks.js';
import { readConductorStatus } from '../conductor/status.js';
import { findMissions, getTree, listAttention } from '../conductor/store.js';
import { neglectEntry } from '../config/schema.js';
import { readConfigView } from '../config/view.js';
import { listItemStates } from '../db/item-state.js';
import { readSyncState, VIEWER_KEY } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { listChecks } from '../preflight/store.js';
import { describeSessions, isClaimed, knownRepos, RECENT_DAYS } from './agent-sessions.js';
import { asideFinder, withoutAside } from './aside.js';
import { loadLastActivity } from './load-activity.js';
import { loadAside } from './load-aside.js';
import { loadClaimingMissions, loadLiveConductor, stillWaiting } from './conductor.js';
import { describeChecks } from './findings.js';
import { splitHandled } from './handled.js';
import { ASKS, type MissionNeedsInput } from './mission-needs.js';
import type { QuietInput } from './neglect.js';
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

const DAY = 24 * 60 * 60 * 1000;

/**
 * The agent sessions of the last days that wait and work on their own, as
 * they are shown. The sessions of a team Conductor is live for are its
 * team's: what they do is said there.
 */
export function loadAgentSessions(
  db: DatabaseSync,
  now: Date,
  clones: readonly TrackedClone[] = listClones(db),
  repos: readonly Repository[] = listRepos(db),
): AgentSession[] {
  const claiming = loadClaimingMissions(db, now);
  return describeSessions({
    sessions: listSessions(db, new Date(now.getTime() - RECENT_DAYS * DAY)),
    live: listAgentEvents(db),
    clones,
    repos: knownRepos(repos, clones),
    marks: listMarks(db),
    keep: (session) => !isClaimed(session, claiming),
    now,
  });
}

/**
 * The page in Conductor of each mission these sessions are marked for, by
 * its id: the link Conductor gave the mission, else its fixed page
 * (contract §5.3). A team's session that is shown with the user's own,
 * while its team does not speak for it, still leads into Conductor this
 * way. None while Conductor is off. Until the Conductor at the configured
 * address was read, what the cache holds may be another's, so then only
 * the fixed pages are used.
 */
export function loadMissionLinks(
  db: DatabaseSync,
  sessions: readonly AgentSession[],
): ReadonlyMap<string, string> {
  const ids = [...new Set(sessions.flatMap((session) => session.mission?.id ?? []))];
  if (ids.length === 0) return new Map();
  const { url } = readConfigView(db).conductor;
  const { state } = readConductorStatus(db, url);
  if (state === 'off') return new Map();
  const given = new Map(
    (state === 'connecting' ? [] : findMissions(db, { ids })).map((mission) => [
      mission.id,
      mission.link,
    ]),
  );
  return new Map(ids.map((id) => [id, given.get(id) ?? linkOr(null, url, PAGES.mission(id))]));
}

/**
 * The agent sessions that wait for the user. Only a hook can say that a
 * session waits, so only the sessions a hook spoke of are read, and most
 * of the time that is none. A session of a team Conductor is live for is
 * left to Conductor's attention list, the one place that says what the
 * team waits for.
 */
function loadWaitingAgents(
  db: DatabaseSync,
  now: Date,
  clones: readonly TrackedClone[],
  repos: readonly Repository[],
): AgentSession[] {
  const live = listAgentEvents(db).filter((event) => event.event === 'waiting');
  if (live.length === 0) return [];
  const ids = live.map((event) => event.session);
  const claiming = loadClaimingMissions(db, now);
  return describeSessions({
    sessions: listSessionsById(db, ids),
    live,
    clones,
    repos: knownRepos(repos, clones),
    marks: listMarks(db, ids),
    keep: (session) => !isClaimed(session, claiming),
    now,
  });
}

/**
 * What Conductor said that a need is built from, or nothing while it is
 * not live. Only the missions the attention list names and the running
 * ones are read, and only the teams of those that ask something, so a long
 * history costs nothing here.
 */
function loadConductorNeeds(
  db: DatabaseSync,
  now: Date,
  timeZone: string,
): Omit<MissionNeedsInput, 'now'> | null {
  const conductor = loadLiveConductor(db, now);
  if (conductor === null) return null;
  const attention = stillWaiting(listAttention(db), now);
  const named = [...new Set(attention.map((item) => item.mission))];
  const asking = new Set(
    attention.filter((item) => ASKS.includes(item.kind)).map((item) => item.mission),
  );
  const trees = new Map<string, readonly TreeAgent[]>();
  for (const mission of asking) {
    const tree = getTree(db, mission);
    if (tree !== null) trees.set(mission, tree.agents);
  }
  return {
    missions: findMissions(db, { ids: named, states: ['running'] }),
    attention,
    trees,
    conductorUrl: conductor.url,
    live: true,
    held: conductor.onHold || conductor.killed,
    readAt: conductor.readAt,
    timeZone,
  };
}

/**
 * What says whether a project has gone quiet, or nothing when the settings
 * turn that off for every project: then what the user last did is not
 * read at all. A project set aside is raised here too, and left out with
 * the rest of its needs wherever they are shown, so that setting it aside
 * does not log its need as cleared. A team is only named as left open
 * while Conductor is live: one it last listed as running may have ended
 * since.
 */
function loadQuiet(db: DatabaseSync, now: Date, timeZone: string): QuietInput | null {
  const { conductor, neglect } = readConfigView(db);
  const watching =
    neglect.quietDays > 0 || neglect.projects.some((entry) => (neglectEntry(entry)?.days ?? 0) > 0);
  if (!watching) return null;
  return {
    activity: loadLastActivity(db, { missionsBy: 'progress' }),
    neglect,
    missions:
      loadLiveConductor(db, now) === null
        ? []
        : findMissions(db, { states: OPEN_MISSION_STATES }).filter((mission) => !mission.gone),
    conductorUrl: conductor.url,
    timeZone,
  };
}

/**
 * Everything that needs the user according to the cache, ranked, put-away
 * items included. The time zone is the user's, for the times of day in
 * what Conductor waits for. It is asked for, never guessed, so that no
 * reader words a time on another clock than the rest of the page.
 */
export function loadNeeds(db: DatabaseSync, now: Date, timeZone: string): NeedItem[] {
  const clones = listClones(db);
  const repos = listRepos(db);
  const agents = loadWaitingAgents(db, now, clones, repos);
  return buildNeeds({
    viewer: cachedViewer(db),
    pullRequests: listPullRequests(db, { state: 'open' }),
    issues: listIssues(db, { state: 'open' }),
    clones,
    agents,
    missionLinks: loadMissionLinks(db, agents),
    findings: describeChecks(listChecks(db), clones),
    repos,
    runs: listRuns(db),
    conductor: loadConductorNeeds(db, now, timeZone),
    quiet: loadQuiet(db, now, timeZone),
    now,
  });
}

/**
 * What needs the user, split into what is shown, what they put away, and
 * the projects they set aside. The needs of a project set aside are left
 * out before anything is put away, so they are not counted as hidden: the
 * project is listed instead, once.
 */
export function loadNeedsList(
  db: DatabaseSync,
  now: Date,
  repo: string | null,
  timeZone: string,
): NeedsList {
  const aside = loadAside(db, now, timeZone);
  const { shown, hidden } = splitHandled(
    withoutAside(loadNeeds(db, now, timeZone), aside),
    listItemStates(db),
    now,
  );
  if (repo === null) return { needs: shown, hidden, aside };
  const here = asideFinder(aside)(repo);
  return {
    needs: shown.filter((need) => need.repo === repo),
    hidden: hidden.filter((entry) => entry.need.repo === repo),
    aside: here === null ? [] : [here],
  };
}
