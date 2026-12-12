import type { DatabaseSync } from 'node:sqlite';
import type { Agents } from '@repo-pulse/shared';
import { listAgentEvents } from '../claude/live-store.js';
import { countUnrecognised, listSessions } from '../claude/session-store.js';
import { listClones } from '../git/clone-store.js';
import { listCommits } from '../github/commit-store.js';
import { buildAgents } from './agents.js';
import { WEEKS } from './stats.js';

const DAY = 24 * 60 * 60 * 1000;

/** What the agents are doing and have done, from the cache. */
export function loadAgents(db: DatabaseSync, now: Date, timeZone: string, enabled = true): Agents {
  // Twelve weeks and the days of the first one, in any time zone.
  const since = new Date(now.getTime() - (WEEKS * 7 + 2) * DAY);
  return buildAgents({
    enabled,
    unrecognised: countUnrecognised(db),
    sessions: listSessions(db, since),
    live: listAgentEvents(db),
    clones: listClones(db),
    commits: listCommits(db, since),
    now,
    timeZone,
  });
}
