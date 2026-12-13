import type { LiveEvent, SyncStatus, Topic } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { GitHubError } from '../github/client.js';
import { Bus } from './bus.js';
import { backoffMs, Scheduler, type SyncTask } from './scheduler.js';

const START = new Date('2026-03-09T10:00:00.000Z');

/** A scheduler on a clock the test moves by hand, with every published event recorded. */
function setup(tasks: SyncTask[], lastSyncAt: Date | null = null) {
  let time = START.getTime();
  const events: LiveEvent[] = [];
  const synced: Date[] = [];
  const bus = new Bus<LiveEvent>();
  bus.subscribe((event) => events.push(event));
  const scheduler = new Scheduler({
    tasks,
    bus,
    now: () => new Date(time),
    budgets: () => [
      { resource: 'graphql', limit: 5000, remaining: 4900, resetAt: '2026-03-09T11:00:00.000Z' },
    ],
    onSynced: (at) => synced.push(at),
    lastSyncAt,
  });
  return {
    scheduler,
    events,
    synced,
    advance: (ms: number) => (time += ms),
    states: () => events.flatMap((event) => (event.type === 'status' ? [event.status.state] : [])),
    changes: () => events.flatMap((event) => (event.type === 'changed' ? [event.topics] : [])),
  };
}

/** A task that counts its runs and does what the test tells it to. */
function task(name: string, intervalMs: number, github = false) {
  const state = { runs: 0, topics: [] as Topic[], error: null as Error | null };
  const definition: SyncTask = {
    name,
    intervalMs,
    github,
    run: () => {
      state.runs++;
      return state.error === null ? Promise.resolve(state.topics) : Promise.reject(state.error);
    },
  };
  return { state, definition };
}

describe('backoffMs', () => {
  it('doubles from 30 seconds up to 10 minutes', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(backoffMs)).toEqual([
      30_000, 30_000, 60_000, 120_000, 240_000, 480_000, 600_000, 600_000,
    ]);
  });
});

describe('Scheduler', () => {
  it('runs every task on the first tick, then each when it is due', async () => {
    const local = task('local', 30_000);
    const needs = task('needs', 60_000, true);
    const { scheduler, advance } = setup([local.definition, needs.definition]);

    await scheduler.tick();
    expect([local.state.runs, needs.state.runs]).toEqual([1, 1]);

    advance(29_000);
    await scheduler.tick();
    expect([local.state.runs, needs.state.runs]).toEqual([1, 1]);

    advance(1_000);
    await scheduler.tick();
    expect([local.state.runs, needs.state.runs]).toEqual([2, 1]);

    advance(8 * 60 * 60 * 1000);
    await scheduler.tick();
    expect([local.state.runs, needs.state.runs]).toEqual([3, 2]);
  });

  it('runs one task ahead of its time when asked, and leaves the others', async () => {
    const local = task('local', 30_000);
    const needs = task('needs', 60_000, true);
    const { scheduler } = setup([local.definition, needs.definition]);
    await scheduler.tick();

    await scheduler.runSoon('local');
    expect([local.state.runs, needs.state.runs]).toEqual([2, 1]);
    await scheduler.runSoon('nothing-by-that-name');
    expect([local.state.runs, needs.state.runs]).toEqual([2, 1]);
  });

  it('publishes what changed, once per kind, and nothing when nothing changed', async () => {
    const local = task('local', 30_000);
    const { scheduler, advance, changes } = setup([local.definition]);
    local.state.topics = ['clones', 'clones', 'findings'];
    await scheduler.tick();
    local.state.topics = [];
    advance(30_000);
    await scheduler.tick();
    expect(changes()).toEqual([['clones', 'findings']]);
  });

  it('reports its state and when GitHub was last reached', async () => {
    const needs = task('needs', 60_000, true);
    const earlier = new Date('2026-03-09T08:00:00.000Z');
    const { scheduler, states, synced } = setup([needs.definition], earlier);

    expect(scheduler.status()).toMatchObject({
      state: 'starting',
      lastSyncAt: earlier.toISOString(),
    });
    await scheduler.tick();
    expect(states()).toEqual(['syncing', 'idle']);
    expect(synced).toEqual([START]);
    expect(scheduler.status()).toEqual({
      state: 'idle',
      lastSyncAt: START.toISOString(),
      retryAt: null,
      problem: null,
      budgets: [
        { resource: 'graphql', limit: 5000, remaining: 4900, resetAt: '2026-03-09T11:00:00.000Z' },
      ],
      tasks: [{ name: 'needs', lastOkAt: START.toISOString(), ok: true }],
      conductor: null,
    });
  });

  it('does not publish a status that has not changed', async () => {
    const local = task('local', 30_000);
    const { scheduler, advance, states } = setup([local.definition]);
    await scheduler.tick();
    advance(1_000);
    await scheduler.tick();
    await scheduler.tick();
    expect(states()).toEqual(['idle']);
  });

  it('waits for the reset when rate-limited, and keeps the local tasks running', async () => {
    const local = task('local', 30_000);
    const needs = task('needs', 60_000, true);
    const stats = task('stats', 3_600_000, true);
    const { scheduler, advance } = setup([local.definition, needs.definition, stats.definition]);
    const reset = new Date(START.getTime() + 20 * 60_000);
    needs.state.error = new GitHubError(
      'rate-limited',
      'GitHub asked repo-pulse to slow down.',
      reset,
    );

    await scheduler.tick();
    expect(scheduler.status()).toMatchObject({
      state: 'rate-limited',
      retryAt: reset.toISOString(),
      problem: 'GitHub asked repo-pulse to slow down.',
    });
    expect(stats.state.runs).toBe(0);

    advance(10 * 60_000);
    await scheduler.syncNow();
    expect([local.state.runs, needs.state.runs]).toEqual([2, 1]);

    needs.state.error = null;
    advance(10 * 60_000);
    await scheduler.tick();
    expect([needs.state.runs, stats.state.runs]).toEqual([2, 1]);
    expect(scheduler.status()).toMatchObject({ state: 'idle', retryAt: null, problem: null });
  });

  it('waits a minute when rate-limited without a time', async () => {
    const needs = task('needs', 60_000, true);
    const { scheduler } = setup([needs.definition]);
    needs.state.error = new GitHubError('rate-limited', 'Slow down.');
    await scheduler.tick();
    expect(scheduler.status().retryAt).toBe(new Date(START.getTime() + 60_000).toISOString());
  });

  it('backs off while offline, and tries at once when asked to sync now', async () => {
    const needs = task('needs', 10_000, true);
    const { scheduler, advance } = setup([needs.definition]);
    needs.state.error = new GitHubError('network', 'Could not reach GitHub.');

    await scheduler.tick();
    expect(scheduler.status()).toMatchObject({
      state: 'offline',
      problem: 'Could not reach GitHub.',
    });
    advance(29_000);
    await scheduler.tick();
    expect(needs.state.runs).toBe(1);
    advance(1_000);
    await scheduler.tick();
    expect(needs.state.runs).toBe(2);
    advance(59_000);
    await scheduler.tick();
    expect(needs.state.runs).toBe(2);

    needs.state.error = null;
    await scheduler.syncNow();
    expect(needs.state.runs).toBe(3);
    expect(scheduler.status()).toMatchObject({ state: 'idle', problem: null });
  });

  it('says so when the token is not accepted, and tries again a minute later', async () => {
    const needs = task('needs', 10_000, true);
    const { scheduler, advance } = setup([needs.definition]);
    needs.state.error = new GitHubError('unauthorized', 'GitHub did not accept the token.');
    await scheduler.tick();
    expect(scheduler.status().state).toBe('signed-out');
    advance(60_000);
    needs.state.error = null;
    await scheduler.tick();
    expect(scheduler.status().state).toBe('idle');
  });

  it('holds back only the task that failed when GitHub itself answered', async () => {
    const needs = task('needs', 10_000, true);
    const stats = task('stats', 10_000, true);
    const { scheduler, advance } = setup([needs.definition, stats.definition]);
    needs.state.error = new GitHubError('server', 'GitHub answered with status 502.');

    await scheduler.tick();
    expect(stats.state.runs).toBe(1);
    expect(scheduler.status()).toMatchObject({
      state: 'idle',
      problem: 'GitHub answered with status 502.',
      tasks: [
        { name: 'needs', lastOkAt: null, ok: false },
        { name: 'stats', ok: true },
      ],
    });
    advance(10_000);
    await scheduler.tick();
    expect([needs.state.runs, stats.state.runs]).toEqual([1, 2]);
  });

  it('never shows the text of an unexpected error', async () => {
    const local = task('local', 5_000);
    const { scheduler, advance } = setup([local.definition]);
    local.state.error = new Error('secret detail from somewhere deep');

    await scheduler.tick();
    expect(scheduler.status().problem).toBe('The local sync failed.');
    advance(5_000);
    await scheduler.tick();
    expect(local.state.runs).toBe(1);
    advance(25_000);
    local.state.error = null;
    await scheduler.tick();
    expect(scheduler.status()).toMatchObject({ problem: null, tasks: [{ ok: true }] });
  });

  it('runs one tick at a time', async () => {
    let release: () => void = () => undefined;
    let runs = 0;
    const slow: SyncTask = {
      name: 'slow',
      intervalMs: 1_000,
      github: false,
      run: () => {
        runs++;
        return new Promise((resolve) => {
          release = () => {
            resolve([]);
          };
        });
      },
    };
    const { scheduler } = setup([slow]);
    const first = scheduler.tick();
    await scheduler.tick();
    release();
    await first;
    expect(runs).toBe(1);
  });

  it('carries how Conductor was read, as its provider says at the moment it is asked', async () => {
    let conductor: SyncStatus['conductor'] = {
      state: 'connecting',
      readAt: null,
      theirContract: null,
    };
    const events: LiveEvent[] = [];
    const bus = new Bus<LiveEvent>();
    bus.subscribe((event) => events.push(event));
    const scheduler = new Scheduler({
      tasks: [],
      bus,
      now: () => START,
      conductor: () => conductor,
    });
    expect(scheduler.status().conductor).toEqual(conductor);
    await scheduler.tick();
    conductor = { state: 'connected', readAt: START.toISOString(), theirContract: null };
    await scheduler.tick();
    const published = events.flatMap((event) =>
      event.type === 'status' ? [event.status.conductor?.state] : [],
    );
    expect(published).toEqual(['connecting', 'connected']);
  });

  it('says nothing of Conductor without a provider, or when its provider fails', () => {
    const { scheduler } = setup([]);
    expect(scheduler.status().conductor).toBeNull();
    const failing = new Scheduler({
      tasks: [],
      bus: new Bus<LiveEvent>(),
      conductor: () => {
        throw new Error('the cache is closed');
      },
    });
    expect(failing.status().conductor).toBeNull();
  });

  it('starts ticking by itself, and stops', async () => {
    const local = task('local', 30_000);
    const { scheduler } = setup([local.definition]);
    scheduler.start();
    scheduler.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    scheduler.stop();
    scheduler.stop();
    expect(local.state.runs).toBe(1);
  });
});
