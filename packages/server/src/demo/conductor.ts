import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CONDUCTOR_CONTRACT,
  type Config,
  type EffectiveConfig,
  type Setting,
  type Topic,
} from '@repo-pulse/shared';
import { listSettings } from '../config/settings.js';
import { offView, type ConfigView } from '../config/view.js';
import { startFakeConductor } from '../conductor/fake.js';
import { fakeConductorState } from '../conductor/fixture.js';
import { parseAttention, parseMeta, parseMissions, parseTree } from '../conductor/schemas.js';
import { writeStoredMeta, writeStoredStatus } from '../conductor/status.js';
import { replaceAttention, saveMissions, saveTree } from '../conductor/store.js';
import { createConductorTask } from '../conductor/task.js';
import { Secret } from '../github/token.js';
import { seedDemoTeamSessions, type DemoTeam } from './agents.js';

/*
 * The demo's Conductor: a stand-in on this machine that serves the
 * invented state of the fixture, read by the same task, client and checks
 * as a real one. The demo never reads the user's own Conductor, whatever
 * the configuration says.
 */

/**
 * How often the stand-in's state is made again for a later "now". Between
 * times it stays the same, so a round reads nothing new; the approval that
 * expires 14 minutes after the state was made is always still waiting.
 */
export const DEMO_CONDUCTOR_STEP_MS = 10 * 60 * 1000;

/** The view of the configuration the demo leaves in the cache: its stand-in at `url`, or no Conductor at all. */
export function demoConfigView(url: string | null): ConfigView {
  const view = offView();
  return url === null ? view : { ...view, conductor: { url, home: '' } };
}

/**
 * The settings as the demo's Settings page lists them: the Conductor and
 * neglect the demo uses, which are its own and come from no file, never
 * the user's, which it ignores.
 */
export function demoSettings(
  config: Config,
  view: ConfigView,
  sources: EffectiveConfig['sources'] = {},
): Setting[] {
  const kept = Object.fromEntries(
    Object.entries(sources).filter(([key]) => !/^(conductor|neglect)\./.test(key)),
  );
  return listSettings({ ...config, ...view }, kept);
}

/** The port the demo's stand-in tries first: the one after the demo's, or any free one when there is none. */
export const standInPort = (port: number): number => (port > 0 && port < 65535 ? port + 1 : 0);

/** The fixture as a round would read it at `now`, through the same checks as a real answer. */
function readFixture(now: Date, url: string) {
  const state = fakeConductorState(now);
  const readAt = now.toISOString();
  const answer = (key: string, items: readonly unknown[]) => ({
    contract: CONDUCTOR_CONTRACT,
    generatedAt: readAt,
    [key]: items,
  });
  const meta = parseMeta({ ...state.meta, contract: CONDUCTOR_CONTRACT, generatedAt: readAt });
  const missions = parseMissions(answer('missions', state.missions), url, readAt);
  const attention = parseAttention(answer('items', state.attention), url);
  if (meta.kind !== 'ok' || missions.kind !== 'ok' || attention.kind !== 'ok') {
    throw new Error('The demo’s Conductor does not read as Conductor’s answers must.');
  }
  const trees = Object.entries(state.trees).map(([mission, agents]) => {
    const tree = parseTree(answer('agents', agents), url, mission);
    // A team that does not read would quietly lose its sessions: say so, as for the rest.
    if (tree.kind !== 'ok')
      throw new Error(`The demo’s Conductor has a team that does not read: ${mission}.`);
    return { mission, agents: tree.value };
  });
  return { readAt, meta: meta.value, missions: missions.value, attention: attention.value, trees };
}

/**
 * Leaves in the cache what earlier rounds against the stand-in at `url`
 * would have left there at `now`, the teams of ended missions included,
 * so the page shows Conductor from its first load; and the sessions of
 * the agents of the teams at work, marked as the hook marks them.
 */
export function seedDemoConductor(db: DatabaseSync, now: Date, url: string): void {
  const { readAt, meta, missions, attention, trees } = readFixture(now, url);
  saveMissions(db, missions);
  replaceAttention(db, attention, readAt);
  for (const { mission, agents } of trees) {
    saveTree(db, { mission, source: 'conductor', agents, readAt });
  }
  const { budgets, usage, waiting } = meta;
  writeStoredMeta(db, { budgets, usage, waiting }, now);
  writeStoredStatus(
    db,
    {
      url,
      state: 'connected',
      readAt,
      theirContract: null,
      tokenFrom: 'demo',
      onHold: meta.onHold,
      killed: meta.killed,
    },
    now,
  );
  const teams = trees.flatMap(({ mission, agents }): DemoTeam[] => {
    const found = missions.find((one) => one.id === mission);
    return found === undefined ? [] : [{ mission, project: found.project, agents }];
  });
  seedDemoTeamSessions(db, now, teams);
}

export interface DemoConductor {
  /** The stand-in's origin, such as `http://127.0.0.1:4400`. */
  url: string;
  /** One round of reading the stand-in, as Conductor's sync task does it. */
  sync: (now: Date) => Promise<Topic[]>;
  close: () => Promise<void>;
}

export interface DemoConductorOptions {
  db: DatabaseSync;
  /** The port to try first. When it is taken, or 0, the system picks a free one. */
  port: number;
  /** When the demo started: the stand-in's state is made for this moment, then again every {@link DEMO_CONDUCTOR_STEP_MS}. */
  startedAt: Date;
  now?: () => Date;
}

/**
 * Starts the demo's stand-in for Conductor and the round that reads it.
 * The stand-in asks for a read token like a real Conductor; this one is
 * made at random for the run and kept in memory only. Manifests are not
 * read: the demo has no Conductor home.
 */
export async function startDemoConductor({
  db,
  port,
  startedAt,
  now = () => new Date(),
}: DemoConductorOptions): Promise<DemoConductor> {
  const token = randomBytes(24).toString('base64url');
  const standIn = await startFakeConductor({
    token,
    state: fakeConductorState(startedAt),
    port,
    now,
  });
  const found = { token: new Secret(token), from: 'demo' } as const;
  const round = createConductorTask({
    db,
    url: standIn.url,
    home: null,
    tokens: { read: () => Promise.resolve(found), forget: () => undefined },
    now,
  });
  return {
    url: standIn.url,
    sync: (at) => {
      const steps = Math.max(
        0,
        Math.floor((at.getTime() - startedAt.getTime()) / DEMO_CONDUCTOR_STEP_MS),
      );
      standIn.set(
        fakeConductorState(new Date(startedAt.getTime() + steps * DEMO_CONDUCTOR_STEP_MS)),
      );
      return round();
    },
    close: () => standIn.close(),
  };
}
