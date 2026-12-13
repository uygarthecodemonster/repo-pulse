import type { DatabaseSync } from 'node:sqlite';
import type { AttentionItem, ConductorOverview } from '@repo-pulse/shared';
import { readStoredMeta, readConductorStatus } from '../conductor/status.js';
import { listAttention } from '../conductor/store.js';
import { readConfigView } from '../config/view.js';

/** The items that still wait at `now`: an approval past its time has been denied by Conductor already. */
export function stillWaiting(items: readonly AttentionItem[], now: Date): AttentionItem[] {
  const at = now.toISOString();
  return items.filter((item) => item.expiresAt === null || item.expiresAt > at);
}

/**
 * How repo-pulse stands with Conductor and what Conductor last said of
 * itself, from the cache alone. Off, it says so and nothing else, whatever
 * an earlier run left behind; and until the Conductor at the configured
 * address was read, what the cache holds may be another's, so it says
 * nothing of it either.
 */
export function loadConductorOverview(db: DatabaseSync, now: Date): ConductorOverview {
  const { url } = readConfigView(db).conductor;
  const status = readConductorStatus(db, url);
  if (status.state === 'off' || status.state === 'connecting') {
    return { status, budgets: [], usage: [], waiting: 0 };
  }
  const { budgets, usage } = readStoredMeta(db);
  return { status, budgets, usage, waiting: stillWaiting(listAttention(db), now).length };
}
