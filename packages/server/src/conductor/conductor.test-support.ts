import type { DatabaseSync } from 'node:sqlite';
import type { AttentionItem, ConductorState, IsoDateTime, TreeAgent } from '@repo-pulse/shared';
import { defaultConfig } from '../config/schema.js';
import { configView, writeConfigView } from '../config/view.js';
import { writeStoredStatus } from './status.js';
import { markGone, replaceAttention, saveMissions, saveTree, type StoredMission } from './store.js';

/*
 * Conductor's missions, items and agents for tests, all invented, on the
 * demo's repositories, and a cache that holds them as the sync task would.
 */

/** The address of the Conductor the tests read. */
export const CONDUCTOR_URL = 'http://127.0.0.1:3000';

/** A running mission with no budgets and no result, read at `readAt`. */
export function mission(
  id: string,
  readAt: IsoDateTime,
  changes: Partial<StoredMission> = {},
): StoredMission {
  return {
    id,
    project: 'tidewater/harbor-api',
    repo: 'tidewater/harbor-api',
    name: `Team ${id}`,
    formation: null,
    state: 'running',
    stalled: false,
    startedAt: readAt,
    endedAt: null,
    lastProgressAt: null,
    progress: null,
    needsOperator: 0,
    budgets: {
      spendUsd: null,
      tokens: null,
      minutes: null,
      agents: null,
      liveAgents: null,
      depth: null,
      spendEstimated: false,
    },
    result: null,
    link: `${CONDUCTOR_URL}/missions/${id}`,
    readAt,
    gone: false,
    ...changes,
  };
}

/** An approval in mission `m-1`, asked at `since`. */
export function attentionItem(
  id: string,
  since: IsoDateTime,
  changes: Partial<AttentionItem> = {},
): AttentionItem {
  return {
    id,
    kind: 'approval',
    mission: 'm-1',
    project: 'tidewater/harbor-api',
    repo: 'tidewater/harbor-api',
    agent: null,
    askedBy: null,
    riskClass: null,
    since,
    expiresAt: null,
    title: 'Approval: a shell command',
    link: `${CONDUCTOR_URL}/attention/${id}`,
    ...changes,
  };
}

/** An agent at work, named as its id. */
export function treeAgent(id: string, parent: string | null = null, name = id): TreeAgent {
  return {
    id,
    parent,
    name,
    depth: parent === null ? 1 : 2,
    sessionId: null,
    state: 'working',
    role: null,
    startedAt: null,
    endedAt: null,
    lastProgressAt: null,
    spendUsd: null,
    link: `${CONDUCTOR_URL}/missions/m-1/agents/${id}`,
  };
}

export interface ConductorCache {
  missions?: readonly StoredMission[];
  attention?: readonly AttentionItem[];
  /** Teams by mission. */
  trees?: Record<string, readonly TreeAgent[]>;
  state?: ConductorState;
  /** Whether everything is on hold in Conductor, and whether its kill switch was used. */
  onHold?: boolean;
  killed?: boolean;
  /** When Conductor was last read well. */
  readAt: IsoDateTime;
}

/** Leaves Conductor in the cache as the server and its sync task would: on, at {@link CONDUCTOR_URL}, and read. */
export function seedConductor(db: DatabaseSync, cache: ConductorCache): void {
  const config = defaultConfig();
  config.conductor.url = CONDUCTOR_URL;
  const at = new Date(cache.readAt);
  writeConfigView(db, configView(config), at);
  writeStoredStatus(
    db,
    {
      url: CONDUCTOR_URL,
      state: cache.state ?? 'connected',
      readAt: cache.readAt,
      theirContract: null,
      tokenFrom: 'environment',
      onHold: cache.onHold ?? false,
      killed: cache.killed ?? false,
    },
    at,
  );
  const missions = cache.missions ?? [];
  saveMissions(
    db,
    missions.map(({ gone: _gone, ...kept }) => kept),
  );
  markGone(db, new Set(missions.filter((kept) => !kept.gone).map((kept) => kept.id)));
  replaceAttention(db, cache.attention ?? [], cache.readAt);
  for (const [id, agents] of Object.entries(cache.trees ?? {})) {
    saveTree(db, { mission: id, source: 'conductor', agents: [...agents], readAt: cache.readAt });
  }
}
