import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { readConductorStatus } from '../conductor/status.js';
import { listAttention, listMissions } from '../conductor/store.js';
import { defaultConfig } from '../config/schema.js';
import { readConfigView, writeConfigView } from '../config/view.js';
import { loadLiveConductor, stillWaiting } from '../data/conductor.js';
import { openDatabase } from '../db/open.js';
import {
  DEMO_CONDUCTOR_STEP_MS,
  demoConfigView,
  demoSettings,
  seedDemoConductor,
  standInPort,
  startDemoConductor,
  type DemoConductor,
} from './conductor.js';
import { seedDemo } from './seed.js';

const STARTED = new Date('2026-12-12T14:00:00.000Z');
const MINUTE = 60_000;

const running: DemoConductor[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((one) => one.close()));
});

/** The demo's world with its stand-in, read on a clock the test moves. */
async function demo(port = 0) {
  const db = openDatabase(':memory:');
  let now = STARTED;
  const conductor = await startDemoConductor({ db, port, startedAt: STARTED, now: () => now });
  running.push(conductor);
  seedDemo(db, STARTED, 'UTC', conductor.url);
  return {
    db,
    conductor,
    at: (ms: number) => {
      now = new Date(STARTED.getTime() + ms);
      return now;
    },
  };
}

/** A port that something else is listening on, for as long as the test runs. */
async function takenPort(): Promise<{ port: number; free: () => Promise<void> }> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return {
    port,
    free: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
      }),
  };
}

describe('demoConfigView', () => {
  it('names the stand-in, and leaves neglect as it is by default', () => {
    expect(demoConfigView('http://127.0.0.1:4400')).toEqual({
      conductor: { url: 'http://127.0.0.1:4400', home: '' },
      neglect: { quietDays: 21, projects: [] },
    });
    expect(demoConfigView(null).conductor).toEqual({ url: '', home: '' });
  });
});

describe('demoSettings', () => {
  it('lists the Conductor and neglect the demo uses, never the user’s, and the rest as they are', () => {
    const config = {
      ...defaultConfig(),
      port: 5000,
      conductor: { url: 'http://127.0.0.1:7070', home: '/home/rowan/.conductor' },
      neglect: { quietDays: 7, projects: ['rowan-vale/homelab'] },
    };
    const listed = demoSettings(config, demoConfigView('http://127.0.0.1:5001'), {
      port: 'file',
      'conductor.url': 'file',
      'neglect.quiet_days': 'file',
    });
    const row = (key: string) => listed.find((setting) => setting.key === key);
    expect(row('conductor.url')).toEqual({
      key: 'conductor.url',
      value: 'http://127.0.0.1:5001',
      source: 'default',
    });
    expect(row('conductor.home')?.value).toBe('');
    expect(row('neglect.quiet_days')).toEqual({
      key: 'neglect.quiet_days',
      value: 21,
      source: 'default',
    });
    expect(row('neglect.projects')?.value).toEqual([]);
    expect(row('port')).toEqual({ key: 'port', value: 5000, source: 'file' });
  });
});

describe('standInPort', () => {
  it('is the port after the demo’s, or any free one when there is none after it', () => {
    expect([standInPort(4399), standInPort(0), standInPort(65534), standInPort(65535)]).toEqual([
      4400, 0, 65535, 0,
    ]);
  });
});

describe('seedDemoConductor', () => {
  it('leaves what a first good read leaves, live, with the demo’s own token', () => {
    const db = openDatabase(':memory:');
    writeConfigView(db, demoConfigView('http://127.0.0.1:4400'), STARTED);
    seedDemoConductor(db, STARTED, 'http://127.0.0.1:4400');
    expect(readConductorStatus(db, 'http://127.0.0.1:4400')).toMatchObject({
      state: 'connected',
      readAt: STARTED.toISOString(),
      tokenFrom: 'demo',
    });
    expect(listMissions(db)).toHaveLength(7);
    expect(listAttention(db)).toHaveLength(5);
    expect(loadLiveConductor(db, new Date(STARTED.getTime() + MINUTE))).not.toBeNull();
  });
});

describe('startDemoConductor', () => {
  it('reads its stand-in with its own token, and finds nothing new until the state is made again', async () => {
    const { db, conductor, at } = await demo();
    expect(readConfigView(db).conductor.url).toBe(conductor.url);
    // The seed is what a first round reads: nothing changes, and the read is fresh.
    expect(await conductor.sync(at(30_000))).toEqual([]);
    expect(readConductorStatus(db, conductor.url)).toMatchObject({
      state: 'connected',
      tokenFrom: 'demo',
      readAt: new Date(STARTED.getTime() + 30_000).toISOString(),
    });
    expect(await conductor.sync(at(DEMO_CONDUCTOR_STEP_MS - MINUTE))).toEqual([]);

    // Made again for a later moment, as the demo runs on: the approval that ran out 14 minutes in still waits.
    expect(await conductor.sync(at(15 * MINUTE))).toEqual(['conductor']);
    const later = at(15 * MINUTE + 30_000);
    expect(loadLiveConductor(db, later)).not.toBeNull();
    expect(stillWaiting(listAttention(db), later)).toHaveLength(5);
    const payments = listMissions(db).find((mission) => mission.name === 'Payments retry');
    expect(payments?.startedAt).toBe(
      new Date(STARTED.getTime() + DEMO_CONDUCTOR_STEP_MS - 48 * MINUTE).toISOString(),
    );
  });

  it('takes the port it is given, or any free one when that is taken, and lets it go when closed', async () => {
    const taken = await takenPort();
    try {
      const { conductor } = await demo(taken.port);
      expect(new URL(conductor.url).port).not.toBe(String(taken.port));
      await conductor.close();
      running.splice(0);
      await expect(fetch(`${conductor.url}/missions/m-4c1e`)).rejects.toThrow();
    } finally {
      await taken.free();
    }
  });
});
