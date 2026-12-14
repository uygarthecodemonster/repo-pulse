import type { DatabaseSync } from 'node:sqlite';
import {
  OPEN_MISSION_STATES,
  type AttentionItem,
  type CoppicerOverview,
  type CoppicerStatus,
  type IsoDateTime,
} from '@repo-pulse/shared';
import { readStoredMeta, readCoppicerStatus } from '../coppicer/status.js';
import { findMissions, listAttention } from '../coppicer/store.js';
import { readConfigView } from '../config/view.js';

/** How long after the last good read what Coppicer said is still taken as how things are. */
export const LIVE_FOR_MS = 2 * 60_000;

/**
 * Whether what the cache holds of Coppicer is how things are now: it is
 * connected, and was read well at most {@link LIVE_FOR_MS} ago. Only then
 * does Coppicer raise a need or move anything: an approval read ten
 * minutes ago may long be answered, and a team that was running may have
 * stopped.
 */
export function isLive(status: Pick<CoppicerStatus, 'state' | 'readAt'>, now: Date): boolean {
  if (status.state !== 'connected' || status.readAt === null) return false;
  return now.getTime() - Date.parse(status.readAt) <= LIVE_FOR_MS;
}

/** What Coppicer is doing now, as far as the cache knows it while it is live. */
export interface LiveCoppicer {
  /** The configured address of Coppicer. */
  url: string;
  /** Whether everything is on hold in Coppicer. */
  onHold: boolean;
  /** Whether Coppicer's kill switch was used. */
  killed: boolean;
  /** When Coppicer was last read well. */
  readAt: IsoDateTime | null;
}

/**
 * How Coppicer stands, from the cache, or null while it is not live: then
 * it raises no need and moves nothing, whatever the cache still holds.
 */
export function loadLiveCoppicer(db: DatabaseSync, now: Date): LiveCoppicer | null {
  const { url } = readConfigView(db).conductor;
  const status = readCoppicerStatus(db, url);
  if (!isLive(status, now)) return null;
  return { url, onHold: status.onHold, killed: status.killed, readAt: status.readAt };
}

/**
 * The missions whose marked sessions are their team's to show: the open
 * ones Coppicer still lists, while it is live. None otherwise, so that a
 * team's agent that waits is never lost while nobody reads what Coppicer
 * says of it.
 */
export function loadClaimingMissions(db: DatabaseSync, now: Date): ReadonlySet<string> {
  if (loadLiveCoppicer(db, now) === null) return new Set();
  return new Set(
    findMissions(db, { states: OPEN_MISSION_STATES })
      .filter((mission) => !mission.gone)
      .map((mission) => mission.id),
  );
}

/** The items that still wait at `now`: an approval past its time has been denied by Coppicer already. */
export function stillWaiting(items: readonly AttentionItem[], now: Date): AttentionItem[] {
  const at = now.toISOString();
  return items.filter((item) => item.expiresAt === null || item.expiresAt > at);
}

/**
 * How repo-pulse stands with Coppicer and what Coppicer last said of
 * itself, from the cache alone. Off, it says so and nothing else, whatever
 * an earlier run left behind; and until the Coppicer at the configured
 * address was read, what the cache holds may be another's, so it says
 * nothing of it either.
 */
export function loadCoppicerOverview(db: DatabaseSync, now: Date): CoppicerOverview {
  const { url } = readConfigView(db).conductor;
  const status = readCoppicerStatus(db, url);
  if (status.state === 'off' || status.state === 'connecting') {
    return { status, budgets: [], usage: [], waiting: 0 };
  }
  const { budgets, usage } = readStoredMeta(db);
  return { status, budgets, usage, waiting: stillWaiting(listAttention(db), now).length };
}
