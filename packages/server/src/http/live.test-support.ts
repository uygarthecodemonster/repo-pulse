import type { LiveEvent, SyncStatus } from '@repo-pulse/shared';
import { Bus } from '../sync/bus.js';
import type { LiveSource } from './live.js';

export const IDLE: SyncStatus = {
  state: 'idle',
  lastSyncAt: '2026-03-09T10:00:00.000Z',
  retryAt: null,
  problem: null,
  budgets: [],
  tasks: [],
  conductor: null,
};

/** A sync that does nothing, for tests of routes that are not about the sync. */
export function quietLive(): LiveSource & { bus: Bus<LiveEvent>; syncs: number } {
  const live = {
    bus: new Bus<LiveEvent>(),
    status: () => IDLE,
    syncs: 0,
    syncNow: () => {
      live.syncs++;
    },
    heartbeatMs: 10,
  };
  return live;
}
