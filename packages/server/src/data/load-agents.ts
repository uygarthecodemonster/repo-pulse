import type { DatabaseSync } from 'node:sqlite';
import { OPEN_MISSION_STATES, type Agents } from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { countUnrecognised, listSessions } from '../claude/session-store.js';
import { listMarks, markedMissions } from '../conductor/marks.js';
import { readConductorStatus, readStoredMeta } from '../conductor/status.js';
import { findMissions, findTrees, listAttention } from '../conductor/store.js';
import { readConfigView } from '../config/view.js';
import { listClones } from '../git/clone-store.js';
import { listCommits } from '../github/commit-store.js';
import { listRepos } from '../github/repo-store.js';
import { knownRepos } from './agent-sessions.js';
import { buildAgents, type AgentsConductorInput } from './agents.js';
import { isLive, loadClaimingMissions } from './conductor.js';
import { WEEKS } from './stats.js';
import { ENDED_SHOWN_MS, MARKED_SHOWN_DAYS } from './swarms.js';

const DAY = 24 * 60 * 60 * 1000;

/**
 * What Conductor said, for its teams: only the missions a team may be shown
 * for, never the history of hundreds. Null while it is off. Until the
 * Conductor at the configured address was read, what the cache holds may be
 * another's, so nothing of it is used.
 */
function loadConductorTeams(db: DatabaseSync, now: Date): AgentsConductorInput | null {
  const { url } = readConfigView(db).conductor;
  const status = readConductorStatus(db, url);
  if (status.state === 'off') return null;
  const live = isLive(status, now);
  if (status.state === 'connecting') {
    return {
      url,
      status,
      live,
      missions: [],
      trees: new Map(),
      attention: [],
      readAt: status.readAt,
      budgets: [],
      usage: [],
    };
  }
  const marked = markedMissions(db, new Date(now.getTime() - MARKED_SHOWN_DAYS * DAY));
  const missions = findMissions(db, {
    ids: marked,
    states: OPEN_MISSION_STATES,
    endedSince: new Date(now.getTime() - ENDED_SHOWN_MS).toISOString(),
  });
  const { budgets, usage } = readStoredMeta(db);
  return {
    url,
    status,
    live,
    missions,
    trees: findTrees(db, [...new Set([...marked, ...missions.map((mission) => mission.id)])]),
    attention: listAttention(db),
    readAt: status.readAt,
    budgets,
    usage,
  };
}

/** What the agents are doing and have done, from the cache. */
export function loadAgents(db: DatabaseSync, now: Date, timeZone: string, enabled = true): Agents {
  // Twelve weeks and the days of the first one, in any time zone.
  const since = new Date(now.getTime() - (WEEKS * 7 + 2) * DAY);
  const clones = listClones(db);
  return buildAgents({
    enabled,
    unrecognised: countUnrecognised(db),
    sessions: listSessions(db, since),
    live: listAgentEvents(db),
    clones,
    repos: knownRepos(listRepos(db), clones),
    marks: listMarks(db),
    claiming: loadClaimingMissions(db, now),
    conductor: loadConductorTeams(db, now),
    commits: listCommits(db, since),
    now,
    timeZone,
  });
}
