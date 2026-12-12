import type { DatabaseSync } from 'node:sqlite';
import type { Finding, PreflightState } from '@repo-pulse/shared';
import { PREFLIGHT_STATES } from '@repo-pulse/shared';
import { readSyncState, writeSyncState } from '../db/sync-state.js';

/** What preflight found in one clone, as the cache keeps it. */
export interface StoredCheck {
  /** The folder of the clone. */
  clone: string;
  /** The fingerprint of the uncommitted work that was checked. */
  stateKey: string;
  checkedAt: string;
  /** False when preflight could not check the clone. */
  ok: boolean;
  findings: Finding[];
}

interface Row {
  clone: string;
  state_key: string;
  checked_at: string;
  ok: number;
  findings: string;
}

const fromRow = (row: Row): StoredCheck => ({
  clone: row.clone,
  stateKey: row.state_key,
  checkedAt: row.checked_at,
  ok: row.ok === 1,
  findings: JSON.parse(row.findings) as Finding[],
});

export function saveCheck(db: DatabaseSync, check: StoredCheck): void {
  db.prepare(
    `INSERT INTO preflight_checks (clone, state_key, checked_at, ok, findings)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (clone) DO UPDATE SET
       state_key = excluded.state_key, checked_at = excluded.checked_at,
       ok = excluded.ok, findings = excluded.findings`,
  ).run(
    check.clone,
    check.stateKey,
    check.checkedAt,
    check.ok ? 1 : 0,
    JSON.stringify(check.findings),
  );
}

export function getCheck(db: DatabaseSync, clone: string): StoredCheck | null {
  const row = db.prepare('SELECT * FROM preflight_checks WHERE clone = ?').get(clone) as
    Row | undefined;
  return row === undefined ? null : fromRow(row);
}

/** Every check in the cache, by folder. */
export function listChecks(db: DatabaseSync): StoredCheck[] {
  const rows = db
    .prepare('SELECT * FROM preflight_checks ORDER BY clone')
    .all() as unknown as Row[];
  return rows.map(fromRow);
}

/** Forgets the checks of every clone but the ones named. Returns how many were forgotten. */
export function removeChecksExcept(db: DatabaseSync, clones: readonly string[]): number {
  const keep = new Set(clones);
  const gone = listChecks(db).filter((check) => !keep.has(check.clone));
  const remove = db.prepare('DELETE FROM preflight_checks WHERE clone = ?');
  for (const check of gone) remove.run(check.clone);
  return gone.length;
}

const STATE_KEY = 'preflight.state';
const VERSION_KEY = 'preflight.version';

export interface PreflightStatus {
  state: PreflightState;
  version: string | null;
}

/** Whether preflight was found the last time it was looked for. Kept so that programs that only read the cache know too. */
export function readStatus(db: DatabaseSync): PreflightStatus {
  const state = readSyncState(db, STATE_KEY);
  const version = readSyncState(db, VERSION_KEY);
  return {
    state: PREFLIGHT_STATES.find((known) => known === state) ?? 'unknown',
    version: typeof version === 'string' ? version : null,
  };
}

/** Returns true when the status is not what it was. */
export function writeStatus(db: DatabaseSync, status: PreflightStatus, now: Date): boolean {
  const before = readStatus(db);
  if (before.state === status.state && before.version === status.version) return false;
  writeSyncState(db, STATE_KEY, status.state, now);
  writeSyncState(db, VERSION_KEY, status.version, now);
  return true;
}
