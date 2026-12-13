import type { ConductorStatus } from './conductor.js';
import type { IsoDateTime } from './time.js';

/** The kinds of data the page shows. A live update names the ones that changed. */
export const TOPICS = [
  'clones',
  'repos',
  'work',
  'ci',
  'feed',
  'stats',
  'agents',
  'findings',
  /** What Conductor said: its missions, their teams and what waits for the operator. */
  'conductor',
  /** What the user snoozed or dismissed. */
  'needs',
] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * What the sync is doing. `offline`, `rate-limited` and `signed-out` mean
 * the page shows the cache and says so.
 */
export const SYNC_STATES = [
  'starting',
  'idle',
  'syncing',
  'offline',
  'rate-limited',
  'signed-out',
] as const;
export type SyncState = (typeof SYNC_STATES)[number];

/** How much of one of GitHub's hourly allowances is left. */
export interface RateBudget {
  resource: string;
  limit: number;
  remaining: number;
  resetAt: IsoDateTime;
}

/** One part of the sync, such as the local scan or the statistics. */
export interface SyncTaskStatus {
  name: string;
  /** When it last finished without an error. */
  lastOkAt: IsoDateTime | null;
  /** False when its latest run failed, so what it feeds may be stale. */
  ok: boolean;
}

export interface SyncStatus {
  state: SyncState;
  /** When data was last fetched from GitHub without an error. */
  lastSyncAt: IsoDateTime | null;
  /** While rate-limited or offline: when the next attempt is made. */
  retryAt: IsoDateTime | null;
  /** One plain sentence about what is wrong, or null. Never a token, a header or a stack. */
  problem: string | null;
  budgets: RateBudget[];
  tasks: SyncTaskStatus[];
  /**
   * How Conductor was read, or null when it is off. Here rather than in a
   * query of its own, so the header has it from the first look and over
   * the event stream.
   */
  conductor: Pick<ConductorStatus, 'state' | 'readAt' | 'theirContract'> | null;
}

/** What the server sends to an open page over its event stream. */
export type LiveEvent =
  { type: 'changed'; topics: Topic[] } | { type: 'status'; status: SyncStatus };
