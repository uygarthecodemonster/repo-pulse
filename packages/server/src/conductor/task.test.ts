import type { DatabaseSync } from 'node:sqlite';
import type { Mission } from '@repo-pulse/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { readSyncState } from '../db/sync-state.js';
import { Secret } from '../github/token.js';
import { STATUS_BASE, type Fetch } from './client.js';
import {
  EMPTY_CONDUCTOR,
  startFakeConductor,
  type FakeConductor,
  type FakeConductorOptions,
  type FakeConductorState,
} from './fake.js';
import { fakeConductorState } from './fixture.js';
import type { Manifest, ManifestRead, ReadManifest } from './manifest.js';
import { takeMarks } from './marks.js';
import type { TokenReader } from './secret.js';
import { readConductorStatus, readStoredMeta, SKIPPED_KEY } from './status.js';
import {
  getTree,
  listAttention,
  listMissions,
  listTrees,
  saveMissions,
  saveTree,
} from './store.js';
import {
  createConductorTask,
  MANIFESTS_PER_ROUND,
  MARKED_DAYS,
  PRUNE_EVERY_MS,
  TREES_PER_ROUND,
} from './task.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const TOKEN = 'made-up-read-token-0123';
/** Long enough for every read to be allowed again (contract §5.5). */
const ROUND_MS = 16_000;
const STATE = fakeConductorState(NOW);

const running: FakeConductor[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((fake) => fake.close()));
});

/** A stand-in for Conductor that the test closes when it ends. */
async function conductor(options: FakeConductorOptions = {}): Promise<FakeConductor> {
  const fake = await startFakeConductor({ token: TOKEN, state: STATE, ...options });
  running.push(fake);
  return fake;
}

/** A token reader that never looks at the environment or the credential store. */
function tokens(token: string | null = TOKEN) {
  const reader: TokenReader & { forgotten: number } = {
    forgotten: 0,
    read: () =>
      Promise.resolve(token === null ? null : { token: new Secret(token), from: 'environment' }),
    forget: () => {
      reader.forgotten++;
    },
  };
  return reader;
}

interface Setup {
  token?: string | null;
  fetch?: Fetch;
  readManifest?: ReadManifest;
  home?: string | null;
  db?: DatabaseSync;
}

/** The task on a clock the test moves by hand. */
function task(url: string, { token = TOKEN, fetch, readManifest, home = null, db }: Setup = {}) {
  let at = NOW.getTime();
  const reader = tokens(token);
  const cache = db ?? openDatabase(':memory:');
  const run = createConductorTask({
    db: cache,
    url,
    home,
    tokens: reader,
    now: () => new Date(at),
    timeoutMs: 500,
    ...(fetch && { fetch }),
    ...(readManifest && { readManifest }),
  });
  return {
    db: cache,
    run,
    tokens: reader,
    status: () => readConductorStatus(cache, url),
    pass: (ms = ROUND_MS) => {
      at += ms;
    },
    at: () => new Date(at).toISOString(),
  };
}

const openIds = ['m-4c1e', 'm-5d20', 'm-61b7', 'm-6a90', 'm-7e02'];

describe('the Conductor task', () => {
  it('reads meta, what waits, the missions and a few teams, and keeps them', async () => {
    const fake = await conductor();
    const { db, run, status } = task(fake.url);

    expect(await run()).toEqual(['conductor']);
    expect(status()).toEqual({
      state: 'connected',
      url: fake.url,
      readAt: NOW.toISOString(),
      theirContract: null,
      tokenFrom: 'environment',
      onHold: false,
      killed: false,
      foreignMarks: 0,
      foreignManifests: 0,
      manifestContract: null,
    });
    expect(listMissions(db)).toHaveLength(7);
    expect(listAttention(db)).toHaveLength(5);
    expect(readStoredMeta(db).budgets.length).toBeGreaterThan(0);
    expect(listTrees(db)).toHaveLength(TREES_PER_ROUND);
    expect(readSyncState(db, SKIPPED_KEY)).toBe(0);
    expect(fake.requests.map(({ path }) => path).slice(0, 3)).toEqual([
      '/meta',
      '/attention',
      '/missions',
    ]);
    expect(
      fake.requests.every(
        ({ method, authorization }) => method === 'GET' && authorization === 'right',
      ),
    ).toBe(true);
  });

  it('gives every open mission its turn, and says nothing once only the same was read again', async () => {
    const fake = await conductor();
    const { db, run, pass, status, at } = task(fake.url);
    await run();
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(
      listTrees(db)
        .map(({ mission }) => mission)
        .sort(),
    ).toEqual(openIds);
    pass();
    expect(await run()).toEqual([]);
    // How it stands is still kept fresh, for the header, and so is when each mission was read.
    expect(status().readAt).toBe(at());
    expect(listMissions(db).every(({ readAt }) => readAt === at())).toBe(true);
  });

  it('changes nothing when asked again too soon, as after "Sync now"', async () => {
    const fake = await conductor();
    const { run, status } = task(fake.url);
    await run();
    const before = status();
    const asked = fake.requests.length;
    expect(await run()).toEqual([]);
    expect(status()).toEqual(before);
    expect(fake.requests).toHaveLength(asked);
  });

  it('reads only what the contract allows when part of the time has passed', async () => {
    const fake = await conductor();
    const { run, pass, status, at } = task(fake.url);
    await run();
    const asked = fake.requests.length;
    pass(6000);
    await run();
    expect(status()).toMatchObject({ state: 'connected', readAt: at() });
    // Only the one team not read yet: the others, and the missions, are not asked for again so soon.
    expect(fake.requests.slice(asked).map(({ path }) => path)).toEqual([
      '/meta',
      '/attention',
      '/missions/m-7e02/tree',
    ]);
  });

  it('keeps what it read when Conductor stops, and says it is not running', async () => {
    const fake = await conductor();
    const { db, run, pass, status } = task(fake.url);
    await run();
    await fake.close();
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status()).toMatchObject({ state: 'not-running', readAt: NOW.toISOString() });
    expect(listMissions(db)).toHaveLength(7);
    expect(listAttention(db)).toHaveLength(5);
    pass();
    expect(await run()).toEqual([]);
  });

  it('marks as gone an open mission Conductor no longer lists, and keeps ended ones', async () => {
    const fake = await conductor();
    const { db, run, pass } = task(fake.url);
    await run();
    const missions = STATE.missions.filter(
      (mission) => !['m-4c1e', 'm-3b55'].includes((mission as { id: string }).id),
    );
    fake.set({ ...STATE, missions });
    pass();
    expect(await run()).toEqual(['conductor']);
    const gone = listMissions(db)
      .filter((mission) => mission.gone)
      .map(({ id }) => id);
    expect(gone).toEqual(['m-4c1e']);
    expect(listMissions(db)).toHaveLength(7);
  });

  it('marks nothing gone from a list with an item it could not read', async () => {
    const fake = await conductor();
    const { db, run, pass } = task(fake.url);
    await run();
    const missions = [{ id: 'not an id' }, ...STATE.missions.slice(1)];
    fake.set({ ...STATE, missions });
    pass();
    await run();
    expect(listMissions(db).filter((mission) => mission.gone)).toEqual([]);
    expect(readSyncState(db, SKIPPED_KEY)).toBe(1);
  });

  it('says why when Conductor answers but cannot be read', async () => {
    const cases: [FakeConductorOptions, Setup, string][] = [
      [{ mode: 'no-api' }, {}, 'no-api'],
      [{}, { token: null }, 'no-token'],
      [{ mode: 'redirect' }, {}, 'unexpected'],
      [{ state: { ...EMPTY_CONDUCTOR, meta: { name: 'not conductor' } } }, {}, 'unexpected'],
    ];
    for (const [options, setup, state] of cases) {
      const fake = await conductor(options);
      const { run, status, db } = task(fake.url, setup);
      expect(await run()).toEqual(['conductor']);
      expect(status().state).toBe(state);
      expect(listMissions(db)).toEqual([]);
    }
  });

  it('says another contract is spoken, and which', async () => {
    const fake = await conductor({ contract: 2 });
    const { run, status } = task(fake.url);
    await run();
    expect(status()).toMatchObject({ state: 'mismatch', theirContract: 2 });
  });

  it('says the token was refused, and looks for it again only now and then', async () => {
    const fake = await conductor();
    const {
      run,
      pass,
      status,
      tokens: reader,
    } = task(fake.url, { token: 'a-wrong-made-up-token' });
    await run();
    expect(status()).toMatchObject({ state: 'rejected', tokenFrom: 'environment' });
    expect(reader.forgotten).toBe(1);
    pass();
    await run();
    expect(reader.forgotten).toBe(1);
    pass(10 * 60_000);
    await run();
    expect(reader.forgotten).toBe(2);
  });

  it('reads the teams of open missions from their manifests while Conductor is not running', async () => {
    const asked: string[] = [];
    const manifests = new Map<string, Manifest>();
    const fake = await conductor();
    const { db, run, pass, status } = task(fake.url, {
      home: '/home/rowan/.conductor',
      readManifest: (home, id) => {
        asked.push(id);
        return Promise.resolve(manifests.get(id) ?? null);
      },
    });
    await run();
    await fake.close();
    expect(asked).toEqual([]);

    const tree = getTree(db, 'm-4c1e');
    // Older than what was read from Conductor: not taken.
    manifests.set('m-4c1e', { kind: 'ok', agents: [], readAt: '2026-12-12T13:00:00.000Z' });
    // Newer: taken, and said.
    manifests.set('m-6a90', { kind: 'ok', agents: [], readAt: '2026-12-12T14:05:00.000Z' });
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status().state).toBe('not-running');
    expect([...asked].sort()).toEqual(openIds);
    expect(getTree(db, 'm-4c1e')).toEqual(tree);
    expect(getTree(db, 'm-6a90')).toMatchObject({ source: 'manifest', agents: [] });
    pass();
    expect(await run()).toEqual([]);
  });

  it('reads the manifests of missions its sessions were marked with lately, never read from Conductor', async () => {
    const asked: string[] = [];
    const db = openDatabase(':memory:');
    const marked = (session: string, mission: string, daysAgo: number) => {
      takeMarks(
        db,
        {
          event: 'active',
          session,
          cwd: `/home/rowan/.conductor/worktrees/harbor-api/${mission}/lead`,
        },
        '/home/rowan/.conductor',
        new Date(NOW.getTime() - daysAgo * 24 * 60 * 60_000),
      );
    };
    marked('s-1', 'm-recent', 1);
    marked('s-2', 'm-old', MARKED_DAYS + 1);
    const { run } = task('http://127.0.0.1:9', {
      db,
      home: '/home/rowan/.conductor',
      readManifest: (_home, id) => {
        asked.push(id);
        return Promise.resolve({ kind: 'ok', agents: [], readAt: '2026-12-12T13:00:00.000Z' });
      },
    });
    expect(await run()).toEqual(['conductor']);
    expect(asked).toEqual(['m-recent']);
    expect(getTree(db, 'm-recent')).toMatchObject({ source: 'manifest' });
  });

  it('reads no manifest without a home', async () => {
    const asked: string[] = [];
    const { run, db } = task('http://127.0.0.1:9', {
      home: '',
      readManifest: (_home, id) => {
        asked.push(id);
        return Promise.resolve(null);
      },
    });
    saveTree(db, { mission: 'm-1', source: 'conductor', agents: [], readAt: NOW.toISOString() });
    await run();
    expect(asked).toEqual([]);
  });

  it('takes a manifest written in the future as written now', async () => {
    const fake = await conductor();
    const { db, run, pass, at } = task(fake.url, {
      home: '/home/rowan/.conductor',
      readManifest: () =>
        Promise.resolve({ kind: 'ok', agents: [], readAt: '2099-01-01T00:00:00.000Z' }),
    });
    await run();
    await fake.close();
    pass();
    await run();
    expect(getTree(db, 'm-4c1e')).toMatchObject({ source: 'manifest', readAt: at() });
  });

  it('passes over a manifest that speaks another contract, and says how many do', async () => {
    const manifests = new Map<string, ManifestRead>([
      ['m-4c1e', { kind: 'mismatch', contract: 2 }],
      ['m-5d20', { kind: 'mismatch', contract: 2 }],
      ['m-6a90', { kind: 'ok', agents: [], readAt: '2026-12-12T14:05:00.000Z' }],
    ]);
    const fake = await conductor();
    const { db, run, pass, status } = task(fake.url, {
      home: '/home/rowan/.conductor',
      readManifest: (_home, id) => Promise.resolve(manifests.get(id) ?? null),
    });
    await run();
    const tree = getTree(db, 'm-4c1e');
    await fake.close();
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(getTree(db, 'm-4c1e')).toEqual(tree);
    expect(getTree(db, 'm-5d20')?.source).not.toBe('manifest');
    expect(getTree(db, 'm-6a90')).toMatchObject({ source: 'manifest' });
    expect(status()).toMatchObject({
      state: 'not-running',
      foreignManifests: 2,
      manifestContract: 2,
    });
    // The same again is no news.
    pass();
    expect(await run()).toEqual([]);

    // Files that speak different contracts are counted, without naming one.
    manifests.set('m-5d20', { kind: 'mismatch', contract: 3 });
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status()).toMatchObject({ foreignManifests: 2, manifestContract: null });

    // One put right is no longer counted.
    manifests.set('m-4c1e', { kind: 'ok', agents: [], readAt: '2026-12-12T14:06:00.000Z' });
    pass();
    await run();
    expect(status()).toMatchObject({ foreignManifests: 1, manifestContract: 3 });
  });

  it('says no swarm file speaks another contract once Conductor is connected again', async () => {
    const fake = await conductor();
    const { run, pass, status } = task(fake.url, {
      home: '/home/rowan/.conductor',
      readManifest: () => Promise.resolve({ kind: 'mismatch', contract: 2 }),
    });
    await run();
    fake.answer('no-api');
    pass();
    await run();
    expect(status()).toMatchObject({ state: 'no-api', foreignManifests: 5, manifestContract: 2 });
    fake.answer('normal');
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status()).toMatchObject({
      state: 'connected',
      foreignManifests: 0,
      manifestContract: null,
    });
  });

  it('says how many swarm files speak another contract once each has had its turn', async () => {
    const db = openDatabase(':memory:');
    // With the open missions, more than one round reads.
    const missions = Array.from({ length: MANIFESTS_PER_ROUND }, (_, n) => `m-later-${n}`);
    for (const [n, mission] of missions.entries()) {
      takeMarks(
        db,
        {
          event: 'active',
          session: `s-${n}`,
          cwd: `/home/rowan/.conductor/worktrees/harbor-api/${mission}/lead`,
        },
        '/home/rowan/.conductor',
        NOW,
      );
    }
    const fake = await conductor();
    const { run, pass, status } = task(fake.url, {
      db,
      home: '/home/rowan/.conductor',
      readManifest: () => Promise.resolve({ kind: 'mismatch', contract: 2 }),
    });
    await run();
    await fake.close();
    // A round reads only some of them: a part is not said, so the count does not climb.
    pass();
    await run();
    expect(status()).toMatchObject({ state: 'not-running', foreignManifests: 0 });
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status()).toMatchObject({
      foreignManifests: openIds.length + missions.length,
      manifestContract: 2,
    });
  });

  it('passes over a manifest that cannot be read, without a word about Conductor', async () => {
    const fake = await conductor();
    const { run, pass, status } = task(fake.url, {
      home: '/home/rowan/.conductor',
      readManifest: () => Promise.reject(new Error('made-up failure')),
    });
    await run();
    await fake.close();
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status().state).toBe('not-running');
  });

  it('never throws, and says once that something went wrong, keeping what it knew', async () => {
    const fake = await conductor({ state: { ...STATE, meta: { ...STATE.meta, onHold: true } } });
    const { db, run, pass, status } = task(fake.url);
    await run();
    // A cache that cannot be read as it should: nothing any answer could cause.
    db.exec('DROP TABLE conductor_trees');
    pass();
    expect(await run()).toEqual(['conductor']);
    expect(status()).toMatchObject({
      state: 'unexpected',
      readAt: NOW.toISOString(),
      onHold: true,
    });
    pass();
    expect(await run()).toEqual([]);
  });

  it('forgets what a Conductor at another address said, before anything is read', async () => {
    const fake = await conductor();
    const first = task(fake.url);
    await first.run();
    expect(listMissions(first.db)).toHaveLength(7);

    // Another Conductor, on another port, that is not running now.
    const other = await conductor();
    await other.close();
    const { run, db, status } = task(other.url, { db: first.db });
    expect(await run()).toEqual(['conductor']);
    expect(status().state).toBe('not-running');
    expect([listMissions(db), listTrees(db), listAttention(db)]).toEqual([[], [], []]);
    expect(readStoredMeta(db).budgets).toEqual([]);
  });

  it('keeps what the same Conductor said when the server starts again', async () => {
    const fake = await conductor();
    const first = task(fake.url);
    await first.run();
    await fake.close();
    const again = task(fake.url, { db: first.db });
    await again.run();
    expect(listMissions(again.db)).toHaveLength(7);
  });

  it('drops what is too old to keep on its first round, then once a day', async () => {
    const ancient = (id: string): Mission => ({
      id,
      project: 'rowan-vale/atlas-cli',
      repo: 'rowan-vale/atlas-cli',
      name: 'Long done',
      formation: null,
      state: 'completed',
      stalled: false,
      startedAt: '2024-12-01T10:00:00.000Z',
      endedAt: '2024-12-01T12:00:00.000Z',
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
      link: `http://127.0.0.1:3999/missions/${id}`,
      readAt: '2024-12-01T12:00:00.000Z',
    });
    const fake = await conductor();
    const { db, run } = task(fake.url);
    await run();
    await fake.close();
    const again = task(fake.url, { db });
    saveMissions(db, [ancient('m-old1')]);
    await again.run();
    expect(listMissions(db).map(({ id }) => id)).not.toContain('m-old1');

    saveMissions(db, [ancient('m-old2')]);
    again.pass();
    await again.run();
    expect(listMissions(db).map(({ id }) => id)).toContain('m-old2');
    again.pass(PRUNE_EVERY_MS);
    expect(await again.run()).toEqual(['conductor']);
    expect(listMissions(db).map(({ id }) => id)).not.toContain('m-old2');
  });

  it('says nothing at all when even the cache cannot be used', async () => {
    const db = openDatabase(':memory:');
    const { run } = task('http://127.0.0.1:9', { db });
    db.close();
    expect(await run()).toEqual([]);
  });
});

describe('the Conductor task, on answers the stand-in never gives', () => {
  const envelope = (content: Record<string, unknown>, contract = 1) =>
    new Response(JSON.stringify({ contract, generatedAt: NOW.toISOString(), ...content }), {
      status: 200,
    });

  /** A fetch that answers each read from a table, `meta` as the stand-in would. */
  function table(answers: Record<string, () => Response>): Fetch {
    return (url) => {
      const path = url.slice(url.indexOf(STATUS_BASE) + STATUS_BASE.length);
      const answer =
        answers[path] ??
        (path === '/meta'
          ? () => envelope({ name: 'conductor' })
          : () => new Response('', { status: 500 }));
      return Promise.resolve(answer());
    };
  }

  const state = (missions: FakeConductorState['missions']) => ({ missions });

  it('stops at a list that speaks another contract, or is not understood', async () => {
    const cases: [Record<string, () => Response>, string, number | null][] = [
      [{ '/attention': () => envelope({ items: [] }, 3) }, 'mismatch', 3],
      [{ '/attention': () => envelope({ nothing: [] }) }, 'unexpected', null],
      [
        { '/attention': () => envelope({ items: [] }), '/missions': () => envelope({}, 2) },
        'mismatch',
        2,
      ],
      [
        { '/attention': () => envelope({ items: [] }), '/missions': () => envelope({}) },
        'unexpected',
        null,
      ],
      [{ '/attention': () => new Response('', { status: 401 }) }, 'no-token', null],
    ];
    for (const [answers, expected, theirs] of cases) {
      const { run, status } = task('http://127.0.0.1:3000', { fetch: table(answers), token: null });
      expect(await run()).toEqual(['conductor']);
      expect(status()).toMatchObject({ state: expected, theirContract: theirs });
    }
  });

  it('changes nothing when Conductor says it is asked too often', async () => {
    let tooOften = false;
    const { run, pass, status } = task('http://127.0.0.1:3000', {
      fetch: table({
        '/meta': () =>
          tooOften ? new Response('', { status: 429 }) : envelope({ name: 'conductor' }),
        '/attention': () => envelope({ items: [] }),
        '/missions': () => envelope(state([])),
      }),
    });
    expect(await run()).toEqual(['conductor']);
    const before = status();
    expect(before).toMatchObject({ state: 'connected', readAt: NOW.toISOString() });
    tooOften = true;
    pass();
    expect(await run()).toEqual([]);
    expect(status()).toEqual(before);
  });

  it('passes over a team it cannot read, without a word about Conductor as a whole', async () => {
    const missions = STATE.missions.slice(0, 1);
    const { run, status, db } = task('http://127.0.0.1:3000', {
      fetch: table({
        '/attention': () => envelope({ items: [] }),
        '/missions': () => envelope(state(missions)),
        '/missions/m-4c1e/tree': () => envelope({ agents: {} }),
      }),
    });
    expect(await run()).toEqual(['conductor']);
    expect(status().state).toBe('connected');
    expect(listTrees(db)).toEqual([]);
  });
});
