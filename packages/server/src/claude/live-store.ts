import type { DatabaseSync } from 'node:sqlite';
import { AGENT_EVENTS, type AgentEvent, type AgentEventKind } from '@repo-pulse/shared';
import { text } from '../db/rows.js';

/** The latest thing a hook said about a session. Conductor's marks are kept apart, in `agent_marks`. */
export interface AgentLive extends Omit<AgentEvent, 'conductor'> {
  at: string;
}

const DAY = 24 * 60 * 60 * 1000;
/** What a hook said is kept this long. After that only the transcript speaks for the session. */
export const LIVE_DAYS = 7;

/** Records what a hook just said, in place of what it said before about the same session. */
export function saveAgentEvent(db: DatabaseSync, event: AgentEvent, now: Date): AgentLive {
  db.prepare('INSERT OR REPLACE INTO agent_live (session, event, at, cwd) VALUES (?, ?, ?, ?)').run(
    event.session,
    event.event,
    now.toISOString(),
    event.cwd,
  );
  db.prepare('DELETE FROM agent_live WHERE at < ?').run(
    new Date(now.getTime() - LIVE_DAYS * DAY).toISOString(),
  );
  return { event: event.event, session: event.session, cwd: event.cwd, at: now.toISOString() };
}

export function listAgentEvents(db: DatabaseSync): AgentLive[] {
  return db
    .prepare('SELECT * FROM agent_live ORDER BY at DESC, session')
    .all()
    .flatMap((row) => {
      const event = text(row, 'event') as AgentEventKind | null;
      if (event === null || !AGENT_EVENTS.includes(event)) return [];
      return [
        {
          event,
          session: text(row, 'session') ?? '',
          at: text(row, 'at') ?? '',
          cwd: text(row, 'cwd'),
        },
      ];
    });
}
