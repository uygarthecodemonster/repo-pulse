import type { DatabaseSync } from 'node:sqlite';
import { flag, number, text, type Row } from '../db/rows.js';
import { emptyTally, type Tally } from './tally.js';

/** One transcript file as the cache knows it. */
export interface StoredSession {
  /** The transcript file. */
  file: string;
  /** The session's id, which is the file's name. */
  id: string;
  /** The file's size and time of change when it was read, which is how a change is noticed. */
  size: number;
  modifiedMs: number;
  /** How many bytes of it have been read. */
  readTo: number;
  /** Whether it was read with titles turned on. */
  withTitles: boolean;
  tally: Tally;
}

export function saveSession(db: DatabaseSync, session: StoredSession): void {
  db.prepare(
    `INSERT OR REPLACE INTO agent_sessions
       (file, id, size, modified_ms, read_to, with_titles, last_at, tally)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    session.file,
    session.id,
    session.size,
    session.modifiedMs,
    session.readTo,
    session.withTitles ? 1 : 0,
    session.tally.lastAt,
    JSON.stringify(session.tally),
  );
}

/** What is known about one transcript file, or null when it was never read. */
export function getSession(db: DatabaseSync, file: string): StoredSession | null {
  const row = db.prepare('SELECT * FROM agent_sessions WHERE file = ?').get(file);
  return row === undefined ? null : fromRow(row);
}

/**
 * The sessions that were active at or after a time, latest first. A session
 * whose file exists in two places is listed once, as the one read last.
 */
export function listSessions(db: DatabaseSync, since: Date): StoredSession[] {
  const seen = new Set<string>();
  return db
    .prepare('SELECT * FROM agent_sessions WHERE last_at >= ? ORDER BY last_at DESC, file')
    .all(since.toISOString())
    .map(fromRow)
    .filter((session) => {
      if (seen.has(session.id)) return false;
      seen.add(session.id);
      return true;
    });
}

/**
 * The folder each session active at or after a time was last in, without
 * the rest of its tally, for a pass over many sessions that only needs
 * where they worked.
 */
export function listSessionFolders(
  db: DatabaseSync,
  since: Date,
): { id: string; cwd: string | null; lastAt: string | null }[] {
  return db
    .prepare(
      `SELECT id, CASE WHEN json_valid(tally) THEN json_extract(tally, '$.cwd') END AS cwd, last_at
       FROM agent_sessions WHERE last_at >= ? ORDER BY last_at DESC, file`,
    )
    .all(since.toISOString())
    .map((row) => ({ id: String(row['id']), cwd: text(row, 'cwd'), lastAt: text(row, 'last_at') }));
}

/** The sessions with these ids, for when only a few are asked about. */
export function listSessionsById(db: DatabaseSync, ids: readonly string[]): StoredSession[] {
  const one = db.prepare('SELECT * FROM agent_sessions WHERE id = ? ORDER BY last_at DESC LIMIT 1');
  return [...new Set(ids)].flatMap((id) => {
    const row = one.get(id);
    return row === undefined ? [] : [fromRow(row)];
  });
}

/** How many transcript files held nothing this version of repo-pulse could read. */
export function countUnrecognised(db: DatabaseSync): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM agent_sessions WHERE last_at IS NULL AND read_to > 0')
    .get();
  return Number(row?.['n'] ?? 0);
}

/** Forgets sessions that ended before a time, and returns how many. */
export function removeSessionsBefore(db: DatabaseSync, before: Date): number {
  const result = db
    .prepare('DELETE FROM agent_sessions WHERE last_at < ?')
    .run(before.toISOString());
  return Number(result.changes);
}

function fromRow(row: Row): StoredSession {
  let tally: Tally;
  try {
    tally = { ...emptyTally(), ...(JSON.parse(text(row, 'tally') ?? '{}') as Partial<Tally>) };
  } catch {
    tally = emptyTally();
  }
  return {
    file: text(row, 'file') ?? '',
    id: text(row, 'id') ?? '',
    size: number(row, 'size') ?? 0,
    modifiedMs: number(row, 'modified_ms') ?? 0,
    readTo: number(row, 'read_to') ?? 0,
    withTitles: flag(row, 'with_titles'),
    tally,
  };
}
