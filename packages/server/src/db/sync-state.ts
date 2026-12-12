import type { DatabaseSync } from 'node:sqlite';

/** Reads one value the sync remembered, or null when it has not stored one. */
export function readSyncState(db: DatabaseSync, key: string): unknown {
  const row = db.prepare('SELECT value FROM sync_state WHERE key = ?').get(key);
  return row === undefined ? null : (JSON.parse(String(row['value'])) as unknown);
}

/** Stores one value for the sync, replacing what was there. */
export function writeSyncState(db: DatabaseSync, key: string, value: unknown, now: Date): void {
  db.prepare(
    `INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), now.toISOString());
}

/** The key under which the time of the last successful sync is kept. */
export const LAST_SYNC_KEY = 'sync.lastSuccessAt';

/** The key under which the signed-in user's login is kept, to tell "mine" from "theirs" later. */
export const VIEWER_KEY = 'github.viewer';
