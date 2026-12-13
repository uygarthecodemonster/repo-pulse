import type { DatabaseSync } from 'node:sqlite';
import type { Agents } from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { countUnrecognised, listSessions } from '../claude/session-store.js';
import { listMarks } from '../conductor/marks.js';
import { listClones } from '../git/clone-store.js';
import { listCommits } from '../github/commit-store.js';
import { listRepos } from '../github/repo-store.js';
import { knownRepos } from './agent-sessions.js';
import { buildAgents } from './agents.js';
import { loadClaimingMissions } from './conductor.js';
import { WEEKS } from './stats.js';

const DAY = 24 * 60 * 60 * 1000;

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
    commits: listCommits(db, since),
    now,
    timeZone,
  });
}
