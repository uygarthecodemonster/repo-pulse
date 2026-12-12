import type { DatabaseSync } from 'node:sqlite';
import type { AgentSession, NeedItem, NeedsList, TrackedClone } from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { listSessions, listSessionsById } from '../claude/session-store.js';
import { listItemStates } from '../db/item-state.js';
import { readSyncState, VIEWER_KEY } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { listRuns } from '../github/ci-runs.js';
import { listRepos } from '../github/repo-store.js';
import { listIssues, listPullRequests } from '../github/work-store.js';
import { listChecks } from '../preflight/store.js';
import { describeSessions, RECENT_DAYS } from './agent-sessions.js';
import { describeChecks } from './findings.js';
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

const DAY = 24 * 60 * 60 * 1000;

/** The agent sessions of the last days, as they are shown. */
export function loadAgentSessions(
  db: DatabaseSync,
  now: Date,
  clones: readonly TrackedClone[] = listClones(db),
): AgentSession[] {
  return describeSessions({
    sessions: listSessions(db, new Date(now.getTime() - RECENT_DAYS * DAY)),
    live: listAgentEvents(db),
    clones,
    now,
  });
}

/**
 * The agent sessions that wait for the user. Only a hook can say that a
 * session waits, so only the sessions a hook spoke of are read, and most
 * of the time that is none.
 */
function loadWaitingAgents(
  db: DatabaseSync,
  now: Date,
  clones: readonly TrackedClone[],
): AgentSession[] {
  const live = listAgentEvents(db).filter((event) => event.event === 'waiting');
  if (live.length === 0) return [];
  const sessions = listSessionsById(
    db,
    live.map((event) => event.session),
  );
  return describeSessions({ sessions, live, clones, now });
}

/** Everything that needs the user according to the cache, ranked, put-away items included. */
export function loadNeeds(db: DatabaseSync, now: Date): NeedItem[] {
  const clones = listClones(db);
  return buildNeeds({
    viewer: cachedViewer(db),
    pullRequests: listPullRequests(db, { state: 'open' }),
    issues: listIssues(db, { state: 'open' }),
    clones,
    agents: loadWaitingAgents(db, now, clones),
    findings: describeChecks(listChecks(db), clones),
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
