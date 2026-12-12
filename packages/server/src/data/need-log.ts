import type { DatabaseSync } from 'node:sqlite';
import type { NeedItem, NeedKind } from '@repo-pulse/shared';
import { inTransaction, text, type Row } from '../db/rows.js';

/** Something that needed the user and no longer does. */
export interface ClearedNeed {
  id: string;
  kind: NeedKind;
  repo: string;
  title: string;
  clearedAt: string;
}

export interface NeedChanges {
  /** What needs the user now and did not at the last look. */
  appeared: NeedItem[];
  /** The ids of what needed the user at the last look and does not now. */
  cleared: string[];
}

/**
 * Compares what needs the user now with what did at the last look, and
 * writes down the difference. Something that comes back after it was
 * cleared counts as new again.
 */
export function recordNeeds(db: DatabaseSync, needs: readonly NeedItem[], now: Date): NeedChanges {
  return inTransaction(db, () => {
    const open = new Set(
      db
        .prepare('SELECT id FROM need_log WHERE cleared_at IS NULL')
        .all()
        .map((row: Row) => text(row, 'id') ?? ''),
    );
    const current = new Set(needs.map((need) => need.id));
    const at = now.toISOString();

    const appear = db.prepare(
      `INSERT INTO need_log (id, kind, repo, title, seen_at, cleared_at) VALUES (?, ?, ?, ?, ?, NULL)
       ON CONFLICT (id) DO UPDATE SET
         kind = excluded.kind, repo = excluded.repo, title = excluded.title,
         seen_at = excluded.seen_at, cleared_at = NULL`,
    );
    const appeared = needs.filter((need) => !open.has(need.id));
    for (const need of appeared) appear.run(need.id, need.kind, need.repo, need.title, at);

    const clear = db.prepare('UPDATE need_log SET cleared_at = ? WHERE id = ?');
    const cleared = [...open].filter((id) => !current.has(id)).sort();
    for (const id of cleared) clear.run(at, id);

    return { appeared, cleared };
  });
}

/** What stopped needing the user since a time, newest first. */
export function listCleared(db: DatabaseSync, since: Date): ClearedNeed[] {
  return db
    .prepare(
      'SELECT * FROM need_log WHERE cleared_at IS NOT NULL AND cleared_at >= ? ORDER BY cleared_at DESC, id',
    )
    .all(since.toISOString())
    .map((row: Row) => ({
      id: text(row, 'id') ?? '',
      kind: (text(row, 'kind') ?? 'stale-pr') as NeedKind,
      repo: text(row, 'repo') ?? '',
      title: text(row, 'title') ?? '',
      clearedAt: text(row, 'cleared_at') ?? '',
    }));
}

/** Forgets what was cleared before a time. */
export function removeClearedBefore(db: DatabaseSync, before: Date): void {
  db.prepare('DELETE FROM need_log WHERE cleared_at IS NOT NULL AND cleared_at < ?').run(
    before.toISOString(),
  );
}
