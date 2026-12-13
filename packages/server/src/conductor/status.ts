import type { DatabaseSync } from 'node:sqlite';
import {
  CONDUCTOR_BUDGETS,
  CONDUCTOR_STATES,
  type ConductorBudget,
  type ConductorStatus,
  type SyncStatus,
  type UsageSource,
} from '@repo-pulse/shared';
import { z } from 'zod';
import { readSyncState, writeSyncState } from '../db/sync-state.js';

/*
 * How repo-pulse stands with Conductor, and what Conductor last said of
 * itself, as the sync task leaves them in the cache. Pages, the settings
 * and the header read them from here, so none of them ever asks Conductor
 * or the credential store anything.
 */

/** The key of the status the sync task leaves. */
export const STATUS_KEY = 'conductor.status';
/** The key of what `meta` last said: the budgets, the usage and the count of what waits. */
export const META_KEY = 'conductor.meta';
/** The key of how many items the last good read left out because they were not right. Never what they held. */
export const SKIPPED_KEY = 'conductor.skipped';
/** The key of how many sessions were marked with another contract, and ignored. */
export const FOREIGN_MARKS_KEY = 'conductor.foreignMarks';
/** The key of how many swarm files speak another contract, and which, as the sync task last read them. */
export const FOREIGN_MANIFESTS_KEY = 'conductor.foreignManifests';

/** The status as the sync task keeps it. The address it was read at says whether it still applies. */
export type StoredStatus = Omit<
  ConductorStatus,
  'url' | 'foreignMarks' | 'foreignManifests' | 'manifestContract'
> & { url: string };

/** Swarm files that speak another contract, and the one they speak when they all speak the same. */
export interface ForeignManifests {
  files: number;
  contract: number | null;
}

/** What Conductor's `meta` last said, besides the status. */
export interface StoredMeta {
  budgets: ConductorBudget[];
  usage: UsageSource[];
  waiting: number | null;
}

const time = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

const storedStatus = z.object({
  url: z.string(),
  state: z.enum(CONDUCTOR_STATES),
  readAt: time.nullable(),
  theirContract: z.number().int().nullable(),
  tokenFrom: z.enum(['environment', 'store', 'none', 'demo']),
  onHold: z.boolean(),
  killed: z.boolean(),
});

const storedMeta = z.object({
  budgets: z.array(
    z.object({
      name: z.enum(CONDUCTOR_BUDGETS),
      used: z.number(),
      limit: z.number().nullable(),
      estimated: z.boolean(),
    }),
  ),
  usage: z.array(z.object({ name: z.string(), usedShare: z.number(), resetsAt: time.nullable() })),
  waiting: count.nullable(),
});

const NO_META: StoredMeta = { budgets: [], usage: [], waiting: null };

const foreignManifestsSchema = z.object({
  files: count,
  contract: z.number().int().positive().nullable(),
});

const NO_FOREIGN_MANIFESTS: ForeignManifests = { files: 0, contract: null };

/** The status the sync task left, or null when there is none or it is not one. */
export function readStoredStatus(db: DatabaseSync): StoredStatus | null {
  const parsed = storedStatus.safeParse(readSyncState(db, STATUS_KEY));
  return parsed.success ? parsed.data : null;
}

/** Leaves the status in the cache. */
export function writeStoredStatus(db: DatabaseSync, status: StoredStatus, now: Date): void {
  writeSyncState(db, STATUS_KEY, status, now);
}

/** What `meta` last said, or nothing when it was never read. */
export function readStoredMeta(db: DatabaseSync): StoredMeta {
  const parsed = storedMeta.safeParse(readSyncState(db, META_KEY));
  return parsed.success ? parsed.data : NO_META;
}

/** Leaves what `meta` said in the cache. Returns true when it is not what it was. */
export function writeStoredMeta(db: DatabaseSync, meta: StoredMeta, now: Date): boolean {
  const before = readStoredMeta(db);
  if (JSON.stringify(before) === JSON.stringify(meta)) return false;
  writeSyncState(db, META_KEY, meta, now);
  return true;
}

function foreignMarks(db: DatabaseSync): number {
  const parsed = count.safeParse(readSyncState(db, FOREIGN_MARKS_KEY));
  return parsed.success ? parsed.data : 0;
}

/** The swarm files the sync task last found speaking another contract, or none. */
export function readForeignManifests(db: DatabaseSync): ForeignManifests {
  const parsed = foreignManifestsSchema.safeParse(readSyncState(db, FOREIGN_MANIFESTS_KEY));
  return parsed.success ? parsed.data : NO_FOREIGN_MANIFESTS;
}

/** Leaves the swarm files that speak another contract in the cache. Returns true when it is not what it was. */
export function writeForeignManifests(
  db: DatabaseSync,
  manifests: ForeignManifests,
  now: Date,
): boolean {
  const before = readForeignManifests(db);
  if (before.files === manifests.files && before.contract === manifests.contract) return false;
  writeSyncState(db, FOREIGN_MANIFESTS_KEY, manifests, now);
  return true;
}

function manifestFacts({
  files,
  contract,
}: ForeignManifests): Pick<ConductorStatus, 'foreignManifests' | 'manifestContract'> {
  return { foreignManifests: files, manifestContract: contract };
}

/**
 * How repo-pulse stands with the Conductor at `url`, the configured
 * address ('' when it is off). A status left for another address says
 * nothing about this one: until the task has read it, it is `connecting`.
 */
export function readConductorStatus(db: DatabaseSync, url: string): ConductorStatus {
  const marks = foreignMarks(db);
  const quiet = {
    readAt: null,
    theirContract: null,
    tokenFrom: 'none',
    onHold: false,
    killed: false,
    foreignMarks: marks,
  } as const;
  // While Conductor is off no swarm file is read, so what was found in them before says nothing now.
  if (url === '')
    return { state: 'off', url: null, ...quiet, ...manifestFacts(NO_FOREIGN_MANIFESTS) };
  const manifests = manifestFacts(readForeignManifests(db));
  const stored = readStoredStatus(db);
  if (stored?.url !== url) return { state: 'connecting', url, ...quiet, ...manifests };
  return { ...stored, url, foreignMarks: marks, ...manifests };
}

/** The part of the status the header shows, or null when Conductor is off. */
export function conductorSyncStatus(db: DatabaseSync, url: string): SyncStatus['conductor'] {
  if (url === '') return null;
  const { state, readAt, theirContract } = readConductorStatus(db, url);
  return { state, readAt, theirContract };
}
