import type { LiveEvent } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { Bus } from '../sync/bus.js';
import { IDLE } from '../http/live.test-support.js';
import { NOW, pr, VIEWER } from './data.test-support.js';
import { listCleared, recordNeeds, type NeedChanges } from './need-log.js';
import { loadNeeds } from './overview.js';
import { trackNeeds } from './track-needs.js';

const conflicting = (id: string) => ({
  kind: 'pr' as const,
  item: pr({ id, mergeable: 'CONFLICTING' }),
});
const resolved = (id: string) => ({ kind: 'pr' as const, item: pr({ id }) });
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

function setup() {
  const db = openDatabase(':memory:');
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  const bus = new Bus<LiveEvent>();
  const changes: NeedChanges[] = [];
  const errors: unknown[] = [];
  const clock = { now: NOW };
  const start = () =>
    trackNeeds({
      db,
      bus,
      now: () => clock.now,
      onChange: (change) => changes.push(change),
      onError: (error) => errors.push(error),
    });
  return { db, bus, changes, errors, clock, start };
}

describe('trackNeeds', () => {
  it('takes what it finds at the start as the baseline, without reporting it', () => {
    const { db, changes, start } = setup();
    saveWork(db, [conflicting('a')]);
    start();
    expect(changes).toEqual([]);
    expect(recordNeeds(db, loadNeeds(db, NOW, 'UTC'), NOW)).toEqual({ appeared: [], cleared: [] });
  });

  it('reports what started and stopped needing the user when the sync changes something', () => {
    const { db, bus, changes, clock, start } = setup();
    saveWork(db, [conflicting('a')]);
    start();

    saveWork(db, [resolved('a'), conflicting('b')]);
    clock.now = later(5);
    bus.publish({ type: 'changed', topics: ['feed', 'work'] });
    expect(changes).toHaveLength(1);
    expect(changes[0]?.appeared.map((need) => need.id)).toEqual(['conflict:b']);
    expect(changes[0]?.cleared).toEqual(['conflict:a']);
    expect(listCleared(db, NOW)).toMatchObject([
      { id: 'conflict:a', clearedAt: later(5).toISOString() },
    ]);
  });

  it('does not look when nothing a need comes from has changed, and reports nothing when nothing differs', () => {
    const { db, bus, changes, start } = setup();
    start();
    saveWork(db, [conflicting('a')]);
    bus.publish({ type: 'changed', topics: ['feed', 'stats', 'needs'] });
    bus.publish({ type: 'status', status: IDLE });
    expect(changes).toEqual([]);
    bus.publish({ type: 'changed', topics: ['clones'] });
    bus.publish({ type: 'changed', topics: ['clones'] });
    expect(changes).toHaveLength(1);
  });

  it('stops when asked to', () => {
    const { db, bus, changes, start } = setup();
    const stop = start();
    stop();
    saveWork(db, [conflicting('a')]);
    bus.publish({ type: 'changed', topics: ['work'] });
    expect(changes).toEqual([]);
    expect(bus.size).toBe(0);
  });

  it('forgets problems cleared long ago', () => {
    const { db, clock, start } = setup();
    saveWork(db, [conflicting('a')]);
    recordNeeds(db, loadNeeds(db, NOW, 'UTC'), NOW);
    saveWork(db, [resolved('a')]);
    recordNeeds(db, loadNeeds(db, NOW, 'UTC'), later(1));
    clock.now = later(89 * 24 * 60);
    start();
    expect(listCleared(db, NOW)).toHaveLength(1);
    clock.now = later(91 * 24 * 60);
    start();
    expect(listCleared(db, NOW)).toEqual([]);
  });

  it('reports a failure instead of throwing it into the sync', () => {
    const { db, bus, errors, start } = setup();
    start();
    db.close();
    bus.publish({ type: 'changed', topics: ['work'] });
    expect(errors).toHaveLength(1);
    start();
    expect(errors).toHaveLength(3);
  });
});
