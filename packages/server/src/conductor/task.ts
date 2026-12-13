import type { DatabaseSync } from 'node:sqlite';
import type { ConductorState, Topic } from '@repo-pulse/shared';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { createConductorClient, type Fetch, type ReadResult } from './client.js';
import { readManifest as readManifestFile, type ReadManifest } from './manifest.js';
import { markedMissions } from './marks.js';
import { parseAttention, parseMeta, parseMissions, parseTree, LIMITS } from './schemas.js';
import { MISSING_RECHECK_MS, type TokenReader } from './secret.js';
import {
  readStoredStatus,
  SKIPPED_KEY,
  writeForeignManifests,
  writeStoredMeta,
  writeStoredStatus,
  type ForeignManifests,
  type StoredStatus,
} from './status.js';
import {
  forgetConductorData,
  getTree,
  markGone,
  openMissionIds,
  removeOldConductorData,
  replaceAttention,
  saveMissions,
  saveTree,
  touchMissions,
} from './store.js';

/** How often Conductor is read. Its own limits (contract §5.5) are kept by the client on top of this. */
export const CONDUCTOR_SECONDS = 15;
/** The most teams read from the status API on one round, the ones read longest ago first. */
export const TREES_PER_ROUND = 4;
/** The most manifests read on one round while Conductor is not connected. */
export const MANIFESTS_PER_ROUND = 12;
/** How often what is too old to keep is dropped: on the first round, then once a day. */
export const PRUNE_EVERY_MS = 24 * 60 * 60 * 1000;
/** The manifests of missions that sessions were marked with this many days back are read too. */
export const MARKED_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

export interface ConductorTaskOptions {
  db: DatabaseSync;
  /** Conductor's origin on this machine, as configured. Never empty: without it there is no task. */
  url: string;
  /** Conductor's home, where its manifests are, or null to read none. */
  home: string | null;
  /** The read token, found once and then kept. */
  tokens: TokenReader;
  now: () => Date;
  fetch?: Fetch;
  /** How long one read may take. Tests make it short. */
  timeoutMs?: number;
  readManifest?: ReadManifest;
}

/** What a read that did not go well says of how repo-pulse stands with Conductor. */
function failedState(result: ReadResult): ConductorState {
  switch (result.kind) {
    case 'ok':
    case 'too-soon':
      return 'connected';
    case 'unreachable':
      return 'not-running';
    case 'no-api':
      return 'no-api';
    case 'rejected':
      return result.tokenSent ? 'rejected' : 'no-token';
    case 'not-found':
    case 'unexpected':
      return 'unexpected';
  }
}

/** How many swarm files speak another contract, and which one, when they all speak the same. */
function foreignManifestsOf(contracts: Iterable<number>): ForeignManifests {
  const spoken = [...contracts];
  const [first] = spoken;
  const same = first !== undefined && spoken.every((contract) => contract === first);
  return { files: spoken.length, contract: same ? first : null };
}

/** A status without its time of reading, to tell whether it changed in a way a page shows. */
function shape({ readAt: _readAt, ...status }: StoredStatus): string {
  return JSON.stringify(status);
}

/**
 * Whose turn it is, among missions that each want something read: the ones
 * never taken come first, in the order given, then the ones taken longest
 * ago. So a mission whose tree cannot be read never keeps the others waiting.
 */
class Turns {
  #count = 0;
  readonly #taken = new Map<string, number>();

  /** Up to `limit` of `ids`, whose turn it is now; they are counted as taken. */
  next(ids: readonly string[], limit: number): string[] {
    for (const id of this.#taken.keys()) if (!ids.includes(id)) this.#taken.delete(id);
    const chosen = ids
      .map((id, at) => ({ id, at, last: this.#taken.get(id) ?? 0 }))
      .sort((a, b) => a.last - b.last || a.at - b.at)
      .slice(0, limit)
      .map(({ id }) => id);
    for (const id of chosen) this.#taken.set(id, ++this.#count);
    return chosen;
  }
}

/** Why a round ended early: how it now stands with Conductor. */
class Stop extends Error {
  constructor(
    readonly state: ConductorState,
    readonly theirContract: number | null = null,
  ) {
    super(state);
  }
}

/**
 * One round of reading Conductor, as a sync task runs it: `meta` first,
 * then what waits for the operator (replaced as a whole), then the
 * missions (kept, and those that were open and are no longer listed marked
 * gone), then the teams of a few open missions. How it went is left in the
 * cache as the status, which is the one place it is said. Once a day it
 * also drops what is too old to keep.
 *
 * It never throws: Conductor not running is a normal state, not a failed
 * sync, and what was read before is kept and shown with its age. While
 * Conductor is not connected, the teams of open missions are read from
 * their manifests instead. A read the contract says is too soon changes
 * nothing. Returns `['conductor']` when what is kept or how it stands
 * changed, and nothing for a round that only read the same again.
 */
export function createConductorTask({
  db,
  url,
  home,
  tokens,
  now,
  fetch,
  timeoutMs,
  readManifest = readManifestFile,
}: ConductorTaskOptions): () => Promise<Topic[]> {
  const client = createConductorClient({
    url,
    token: async () => (await tokens.read())?.token ?? null,
    now,
    ...(fetch && { fetch }),
    ...(timeoutMs !== undefined && { timeoutMs }),
  });
  /** When the token was last dropped after Conductor refused it, so the store is asked again at most every 10 minutes. */
  let forgotAt = Number.NEGATIVE_INFINITY;
  /** When old data was last dropped. */
  let prunedAt = Number.NEGATIVE_INFINITY;
  /** When each mission's manifest and tree were last asked for, so that every open mission gets its turn. */
  const manifestTurns = new Turns();
  const treeTurns = new Turns();
  /**
   * The missions whose manifest speaks another contract, and the contract
   * it speaks, as last read. Kept from round to round, since a round reads
   * only some of the manifests.
   */
  const foreignManifests = new Map<string, number>();
  /** The missions whose manifest has had its turn since the count was cleared. */
  const heard = new Set<string>();

  /**
   * Reads the manifests of open missions, the ones looked at longest ago
   * first. Says whether a team changed, and whether every manifest has had
   * its turn since the count was cleared: until then the count is only part
   * of it, and would climb from round to round.
   */
  const readManifests = async (): Promise<{ changed: boolean; heardAll: boolean }> => {
    if (home === null || home === '') return { changed: false, heardAll: true };
    let changed = false;
    const at = now().toISOString();
    // The open missions in the cache, and those its sessions were marked with lately: Conductor may never have been read.
    const missions = [
      ...new Set([...openMissionIds(db), ...markedMissions(db, ago(now(), MARKED_DAYS))]),
    ];
    for (const id of foreignManifests.keys()) {
      if (!missions.includes(id)) foreignManifests.delete(id);
    }
    for (const id of heard) if (!missions.includes(id)) heard.delete(id);
    for (const id of manifestTurns.next(missions, MANIFESTS_PER_ROUND)) {
      // A manifest that cannot be read is no news about Conductor: it is passed over.
      const manifest = await readManifest(home, id, url).catch(() => null);
      heard.add(id);
      // One that speaks another contract is passed over too, but said, as contract §6 asks.
      if (manifest?.kind === 'mismatch') foreignManifests.set(id, manifest.contract);
      else foreignManifests.delete(id);
      if (manifest?.kind !== 'ok') continue;
      // Agents can set a file's time, so one in the future counts as written now.
      const readAt = manifest.readAt > at ? at : manifest.readAt;
      const known = getTree(db, id);
      // What was read from Conductor after the manifest was written is newer.
      if (known !== null && known.readAt >= readAt) continue;
      if (saveTree(db, { mission: id, source: 'manifest', agents: manifest.agents, readAt })) {
        changed = true;
      }
    }
    return { changed, heardAll: missions.every((id) => heard.has(id)) };
  };

  /** One read, or a stop when it did not go well. Null when it was too soon. */
  const read = async (path: string): Promise<{ body: unknown; changed: boolean } | null> => {
    const result = await client.read(path);
    if (result.kind === 'too-soon') return null;
    if (result.kind === 'ok') return { body: result.body, changed: result.changed };
    if (result.kind === 'rejected' && result.tokenSent) {
      const at = now().getTime();
      // The user may have put the token right since: look for it again, but not on every round.
      if (at - forgotAt >= MISSING_RECHECK_MS || at < forgotAt) {
        forgotAt = at;
        tokens.forget();
      }
    }
    throw new Stop(failedState(result));
  };

  /** Drops what is too old to keep, now and then. Here rather than in a GitHub task, so it runs signed out too. */
  const prune = (at: Date): boolean => {
    const time = at.getTime();
    if (time - prunedAt < PRUNE_EVERY_MS && time >= prunedAt) return false;
    prunedAt = time;
    return removeOldConductorData(db, at) > 0;
  };

  const round = async (): Promise<Topic[]> => {
    const at = now();
    const readAt = at.toISOString();
    const before = readStoredStatus(db);
    const known = before?.url === url ? before : null;
    // What another Conductor said, at an address no longer configured, is not this one's.
    let changed = known === null && forgetConductorData(db);
    if (prune(at)) changed = true;
    const found = await tokens.read().catch(() => null);
    const status: StoredStatus = {
      url,
      state: 'connected',
      readAt: known?.readAt ?? null,
      theirContract: null,
      tokenFrom: found?.from ?? 'none',
      onHold: known?.onHold ?? false,
      killed: known?.killed ?? false,
    };
    let skipped = 0;
    let heardAll = true;

    try {
      const metaRead = await read('/meta');
      // Asked again too soon, as after "Sync now": what is kept, and how it stands, stay as they are.
      if (metaRead === null) return changed ? ['conductor'] : [];
      const meta = parseMeta(metaRead.body);
      if (meta.kind === 'mismatch') throw new Stop('mismatch', meta.contract);
      if (meta.kind === 'unexpected') throw new Stop('unexpected');
      status.onHold = meta.value.onHold;
      status.killed = meta.value.killed;
      const { budgets, usage, waiting } = meta.value;
      if (writeStoredMeta(db, { budgets, usage, waiting }, at)) changed = true;
      skipped += meta.skipped;

      const attentionRead = await read('/attention');
      if (attentionRead !== null) {
        const attention = parseAttention(attentionRead.body, url);
        if (attention.kind === 'mismatch') throw new Stop('mismatch', attention.contract);
        if (attention.kind === 'unexpected') throw new Stop('unexpected');
        if (replaceAttention(db, attention.value, readAt)) changed = true;
        skipped += attention.skipped;
      }

      const missionsRead = await read('/missions');
      if (missionsRead !== null) {
        const missions = parseMissions(missionsRead.body, url, readAt);
        if (missions.kind === 'mismatch') throw new Stop('mismatch', missions.contract);
        if (missions.kind === 'unexpected') throw new Stop('unexpected');
        skipped += missions.skipped;
        const ids = missions.value.map((mission) => mission.id);
        // The same answer as last time, as on most rounds: only when it was read moves, in one write.
        const same = !missionsRead.changed && touchMissions(db, ids, readAt);
        if (!same && saveMissions(db, missions.value)) changed = true;
        // Only a whole list says a mission is no longer there: not one cut at the limit, nor one with an item that was not right.
        if (!same && missions.skipped === 0 && missions.value.length < LIMITS.missions) {
          if (markGone(db, new Set(ids)) > 0) {
            changed = true;
          }
        }
      }

      for (const id of treeTurns.next(openMissionIds(db), TREES_PER_ROUND)) {
        // A team that cannot be read now is read on a later round; it says nothing of Conductor as a whole.
        const result = await client.read(`/missions/${id}/tree`);
        if (result.kind !== 'ok') continue;
        const tree = parseTree(result.body, url, id);
        if (tree.kind !== 'ok') continue;
        if (saveTree(db, { mission: id, source: 'conductor', agents: tree.value, readAt })) {
          changed = true;
        }
      }
      status.readAt = readAt;
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      status.state = error.state;
      status.theirContract = error.theirContract;
      const manifests = await readManifests();
      if (manifests.changed) changed = true;
      heardAll = manifests.heardAll;
    }

    if (readSyncState(db, SKIPPED_KEY) !== skipped && status.state === 'connected') {
      writeSyncState(db, SKIPPED_KEY, skipped, at);
    }
    // While Conductor is connected no manifest is read, so none is said to speak another contract.
    if (status.state === 'connected') {
      foreignManifests.clear();
      heard.clear();
    }
    // Otherwise what was said before stands until every manifest has had its turn, as after a restart.
    if (heardAll && writeForeignManifests(db, foreignManifestsOf(foreignManifests.values()), at)) {
      changed = true;
    }
    writeStoredStatus(db, status, at);
    if (known === null || shape(known) !== shape(status)) changed = true;
    return changed ? ['conductor'] : [];
  };

  return async () => {
    try {
      return await round();
    } catch {
      // Something no read should cause, such as a cache that cannot be written. Never a failed sync of
      // its own: it is said once, as an answer not understood, and the next round tries again.
      try {
        const before = readStoredStatus(db);
        const known = before?.url === url ? before : null;
        if (known?.state !== 'unexpected') {
          writeStoredStatus(
            db,
            {
              url,
              state: 'unexpected',
              readAt: known?.readAt ?? null,
              theirContract: null,
              tokenFrom: known?.tokenFrom ?? 'none',
              // What was last known of the hold and the kill switch is still the best there is.
              onHold: known?.onHold ?? false,
              killed: known?.killed ?? false,
            },
            now(),
          );
          return ['conductor'];
        }
      } catch {
        // The cache itself cannot be used; there is nothing left to say it with.
      }
      return [];
    }
  };
}
