import { mkdirSync } from 'node:fs';
import type { Config, LiveEvent } from '@repo-pulse/shared';
import { trackNeeds } from './data/track-needs.js';
import { databaseFile, openDatabase } from './db/open.js';
import { LAST_SYNC_KEY, readSyncState, writeSyncState } from './db/sync-state.js';
import { GitHubSession } from './github/session.js';
import { resolveToken } from './github/token.js';
import { createApp } from './http/app.js';
import { listen, type RunningServer } from './http/listen.js';
import { Bus } from './sync/bus.js';
import { Scheduler } from './sync/scheduler.js';
import { createSyncTasks } from './sync/tasks.js';

export interface ServerOptions {
  config: Config;
  /** The folder that holds the cache. `:memory:` keeps the cache in memory, for tests. */
  dataDir: string;
  version: string;
  /** The port to listen on instead of the configured one. 0 lets the system choose. */
  port?: number;
  /** Where the GitHub token comes from. By default the GitHub CLI, then `GITHUB_TOKEN`. */
  session?: GitHubSession;
  /** Told about errors a route did not handle. */
  onError?: (error: unknown) => void;
}

export interface Server extends RunningServer {
  scheduler: Scheduler;
}

/**
 * Starts everything: opens the cache, starts listening on the loopback
 * address, and starts the sync. The page is served from the cache at once;
 * the first sync runs behind it.
 */
export async function startServer({
  config,
  dataDir,
  version,
  port = config.port,
  session = new GitHubSession(() => resolveToken({ env: process.env })),
  onError,
}: ServerOptions): Promise<Server> {
  const inMemory = dataDir === ':memory:';
  if (!inMemory) mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(inMemory ? dataDir : databaseFile(dataDir));

  const bus = new Bus<LiveEvent>();
  const lastSyncAt = readSyncState(db, LAST_SYNC_KEY);
  const scheduler = new Scheduler({
    tasks: createSyncTasks({ db, config, session }),
    bus,
    budgets: () => session.budgets(),
    onSynced: (at) => {
      writeSyncState(db, LAST_SYNC_KEY, at.toISOString(), at);
    },
    lastSyncAt: typeof lastSyncAt === 'string' ? new Date(lastSyncAt) : null,
  });
  const live = {
    bus,
    status: () => scheduler.status(),
    syncNow: () => void scheduler.syncNow(),
  };

  let running: RunningServer;
  try {
    running = await listen(port, (actual) =>
      createApp({ db, version, live, port: actual, ...(onError && { onError }) }),
    );
  } catch (error) {
    db.close();
    throw error;
  }
  // Before the sync starts, so that the first thing it changes is compared with what was there.
  const stopTracking = trackNeeds({ db, bus, ...(onError && { onError }) });
  scheduler.start();

  return {
    ...running,
    scheduler,
    close: async () => {
      scheduler.stop();
      stopTracking();
      await running.close();
      // A sync that is still running finishes against a closed cache and fails quietly.
      db.close();
    },
  };
}
