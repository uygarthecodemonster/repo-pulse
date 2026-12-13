import type { DatabaseSync } from 'node:sqlite';
import {
  CONDUCTOR_CONTRACT,
  type AgentEvent,
  type IsoDateTime,
  type SessionMission,
} from '@repo-pulse/shared';
import { z } from 'zod';
import { inTransaction, number, text, type Row } from '../db/rows.js';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { markOfFolder } from './paths.js';
import { FOREIGN_MARKS_KEY } from './status.js';

/*
 * Which of Conductor's teams a session works for. The hook brings the
 * marks Conductor leaves in each session's environment (contract §4.1);
 * where it could not, the worktree a session works in says the mission
 * (§4.2). Both are worked out when an event or a transcript comes in, so
 * that no reader of the cache needs to know where Conductor's home is.
 * Only ids, short names, a depth and a project are kept.
 */

/** Where a session's marks came from: the hook, or the path of the worktree it works in. */
export type MarkSource = 'hook' | 'folder';

/** A session's marks as the cache keeps them. */
export interface SessionMark {
  session: string;
  source: MarkSource;
  mission: string;
  agent: string | null;
  parent: string | null;
  depth: number | null;
  name: string | null;
  /** The project, `owner/name`, as the hook was told it. */
  project: string | null;
  /** The project's short name, as the worktree's path gives it. */
  slug: string | null;
  /** When the marks were last seen. */
  at: IsoDateTime;
}

/** The key of the sessions found marked with another contract, newest last. */
export const FOREIGN_SESSIONS_KEY = 'conductor.foreignSessions';
/** The most of those sessions remembered, so a long-running machine keeps a small list. */
export const FOREIGN_SESSIONS_MAX = 500;

const sessionIds = z.array(z.string()).max(FOREIGN_SESSIONS_MAX);

function foreignSessions(db: DatabaseSync): string[] {
  const parsed = sessionIds.safeParse(readSyncState(db, FOREIGN_SESSIONS_KEY));
  return parsed.success ? parsed.data : [];
}

/** Whether a session was found marked with a contract repo-pulse does not speak. */
function isForeign(db: DatabaseSync, session: string): boolean {
  return foreignSessions(db).includes(session);
}

/**
 * Remembers a session marked with another contract (contract §6), whose
 * marks are not kept: another version may mean something else by them. It
 * is counted once, for the Settings page to say so, and its worktree is not
 * taken as a mark either. Returns true the first time.
 */
export function noteForeignSession(db: DatabaseSync, session: string, now: Date): boolean {
  const known = foreignSessions(db);
  if (known.includes(session)) return false;
  const count = z.number().int().nonnegative().safeParse(readSyncState(db, FOREIGN_MARKS_KEY));
  inTransaction(db, () => {
    writeSyncState(db, FOREIGN_SESSIONS_KEY, [...known, session].slice(-FOREIGN_SESSIONS_MAX), now);
    writeSyncState(db, FOREIGN_MARKS_KEY, (count.success ? count.data : 0) + 1, now);
    // What its folder said before its marks came in no longer holds.
    db.prepare("DELETE FROM agent_marks WHERE session = ? AND source = 'folder'").run(session);
  });
  return true;
}

function saveMark(db: DatabaseSync, mark: SessionMark): void {
  db.prepare(
    `INSERT OR REPLACE INTO agent_marks
       (session, source, mission, agent, parent, depth, name, project, slug, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    mark.session,
    mark.source,
    mark.mission,
    mark.agent,
    mark.parent,
    mark.depth,
    mark.name,
    mark.project,
    mark.slug,
    mark.at,
  );
}

/**
 * Keeps what a worktree's path says of a session, unless the hook marked it
 * or it was marked with another contract: the hook's marks say more, and a
 * foreign session is not this contract's. Returns true when the marks
 * changed.
 */
export function saveFolderMark(
  db: DatabaseSync,
  session: string,
  home: string,
  cwd: string | null,
  at: IsoDateTime,
): boolean {
  const folder = cwd === null ? null : markOfFolder(home, cwd);
  if (folder === null) return false;
  const known = db.prepare('SELECT * FROM agent_marks WHERE session = ?').get(session);
  if (known?.['source'] === 'hook') return false;
  if (
    known?.['mission'] === folder.mission &&
    known['name'] === folder.agentName &&
    known['slug'] === folder.slug &&
    String(known['at']) >= at
  ) {
    return false;
  }
  if (isForeign(db, session)) return false;
  saveMark(db, {
    session,
    source: 'folder',
    mission: folder.mission,
    agent: null,
    parent: null,
    depth: null,
    name: folder.agentName,
    project: null,
    slug: folder.slug,
    at,
  });
  return true;
}

/**
 * Takes Conductor's marks from what a hook just said. Marks of this
 * contract replace what was kept of the session (the latest valid marks
 * win); marks of another contract, or of one the hook could not read, are
 * counted and not kept, and neither is the session's folder: neither side
 * guesses (contract §6). An event without marks never touches the hook's,
 * and only lets the session's folder speak.
 */
export function takeMarks(
  db: DatabaseSync,
  { session, cwd, conductor }: AgentEvent,
  home: string,
  now: Date,
): void {
  const at = now.toISOString();
  if (conductor === null) {
    noteForeignSession(db, session, now);
    return;
  }
  if (conductor !== undefined) {
    if (conductor.contract !== CONDUCTOR_CONTRACT) {
      noteForeignSession(db, session, now);
      return;
    }
    if (conductor.mission !== null) {
      const folder = cwd === null ? null : markOfFolder(home, cwd);
      saveMark(db, {
        session,
        source: 'hook',
        mission: conductor.mission,
        agent: conductor.agent,
        parent: conductor.parent,
        depth: conductor.depth,
        name: conductor.name,
        project: conductor.project,
        slug: folder?.mission === conductor.mission ? folder.slug : null,
        at,
      });
      return;
    }
  }
  saveFolderMark(db, session, home, cwd, at);
}

/**
 * Works out the marks of sessions read from their transcripts, which a
 * hook may never have spoken of: where a session works in one of
 * Conductor's worktrees, its path says the team. Returns how many changed.
 */
export function markSessionFolders(
  db: DatabaseSync,
  home: string,
  sessions: readonly { id: string; cwd: string | null; lastAt: string | null }[],
): number {
  if (home === '') return 0;
  return inTransaction(db, () => {
    let changed = 0;
    for (const { id, cwd, lastAt } of sessions) {
      if (lastAt === null) continue;
      if (saveFolderMark(db, id, home, cwd, lastAt)) changed++;
    }
    return changed;
  });
}

function markOf(row: Row): SessionMark | null {
  const session = text(row, 'session');
  const source = text(row, 'source');
  const mission = text(row, 'mission');
  const at = text(row, 'at');
  if (session === null || mission === null || at === null) return null;
  if (source !== 'hook' && source !== 'folder') return null;
  return {
    session,
    source,
    mission,
    agent: text(row, 'agent'),
    parent: text(row, 'parent'),
    depth: number(row, 'depth'),
    name: text(row, 'name'),
    project: text(row, 'project'),
    slug: text(row, 'slug'),
    at,
  };
}

/** The marks of every session, or of the sessions among `ids`, by session. */
export function listMarks(db: DatabaseSync, ids?: readonly string[]): Map<string, SessionMark> {
  const rows =
    ids === undefined
      ? db.prepare('SELECT * FROM agent_marks').all()
      : db
          .prepare('SELECT * FROM agent_marks WHERE session IN (SELECT value FROM json_each(?))')
          .all(JSON.stringify(ids));
  const marks = new Map<string, SessionMark>();
  for (const row of rows) {
    const mark = markOf(row);
    if (mark !== null) marks.set(mark.session, mark);
  }
  return marks;
}

/** The missions that sessions were marked with at `since` or later, the latest first. */
export function markedMissions(db: DatabaseSync, since: Date): string[] {
  return db
    .prepare(
      `SELECT mission FROM agent_marks WHERE at >= ?
       GROUP BY mission ORDER BY MAX(at) DESC, mission`,
    )
    .all(since.toISOString())
    .map((row) => String(row['mission']));
}

/** A session's team, as a session shows it. */
export function missionOfMark(mark: SessionMark): SessionMission {
  return {
    id: mark.mission,
    agent: mark.agent,
    parent: mark.parent,
    name: mark.name,
    depth: mark.depth,
  };
}

/**
 * Forgets the marks of sessions that are forgotten: last seen before a
 * time, and with no transcript kept. Returns how many.
 */
export function removeMarksBefore(db: DatabaseSync, before: Date): number {
  const result = db
    .prepare(
      `DELETE FROM agent_marks
       WHERE at < ? AND session NOT IN (SELECT id FROM agent_sessions)`,
    )
    .run(before.toISOString());
  return Number(result.changes);
}
