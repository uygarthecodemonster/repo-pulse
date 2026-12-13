import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { Config, EffectiveConfig, LiveEvent } from '@repo-pulse/shared';
import { conductorSyncStatus, readConductorStatus } from './conductor/status.js';
import { listSettings } from './config/settings.js';
import { configView, writeConfigView } from './config/view.js';
import { systemTimeZone } from './data/calendar.js';
import { trackNeeds } from './data/track-needs.js';
import { keepDemoAgentWorking } from './demo/agents.js';
import {
  demoConfigView,
  demoSettings,
  standInPort,
  startDemoConductor,
  type DemoConductor,
} from './demo/conductor.js';
import { seedDemo } from './demo/seed.js';
import { databaseFile, openDatabase } from './db/open.js';
import { LAST_SYNC_KEY, readSyncState, writeSyncState } from './db/sync-state.js';
import { listClones } from './git/clone-store.js';
import { GitHubSession } from './github/session.js';
import { resolveToken } from './github/token.js';
import { createApp } from './http/app.js';
import { listen, type RunningServer } from './http/listen.js';
import { Bus } from './sync/bus.js';
import { Scheduler, type SyncTask } from './sync/scheduler.js';
import { createSyncTasks, type SyncTaskOptions } from './sync/tasks.js';
import { storeOf } from './telegram/credentials.js';
import { readTelegramStatus } from './telegram/task.js';
import { CloneWatcher } from './sync/watch.js';

export interface ServerOptions {
  config: Config;
  /** Where each setting came from, and the file that was looked for, as the settings page shows them. */
  loadedFrom?: Pick<EffectiveConfig, 'sources' | 'file'>;
  /** The folder that holds the cache. `:memory:` keeps the cache in memory, for tests. */
  dataDir: string;
  version: string;
  /** The port to listen on instead of the configured one. 0 lets the system choose. */
  port?: number;
  /** Where the GitHub token comes from. By default the GitHub CLI, then `GITHUB_TOKEN`. */
  session?: GitHubSession;
  /** How Conductor's token is found and Conductor is asked, for tests. By default the environment, the credential store and `fetch`. */
  conductor?: SyncTaskOptions['conductor'];
  /** Told about errors a route did not handle. */
  onError?: (error: unknown) => void;
  /** The folder that holds the built page. By default the web package's build output. */
  webDir?: string | null;
  /**
   * Show the demo's invented data. Nothing is read from disk or from GitHub,
   * and nothing is kept when the server stops.
   */
  demo?: boolean;
}

export interface Server extends RunningServer {
  scheduler: Scheduler;
}

/**
 * The demo has nothing to fetch from GitHub. Its one task keeps "last
 * synced" fresh, as a quiet sync would, keeps the demo's working agent at
 * work, and reads its stand-in Conductor as the Conductor task would.
 */
const demoTask = (db: DatabaseSync, conductor: DemoConductor): SyncTask => ({
  name: 'demo',
  intervalMs: 30_000,
  github: true,
  run: () => {
    const now = new Date();
    keepDemoAgentWorking(db, now);
    return conductor.sync(now);
  },
});

/** Where the built page is, next to this package, or null when it has not been built. */
function builtPage(): string | null {
  const dir = fileURLToPath(new URL('../../web/dist', import.meta.url));
  return existsSync(path.join(dir, 'index.html')) ? dir : null;
}

/**
 * Starts everything: opens the cache, starts listening on the loopback
 * address, and starts the sync. The page is served from the cache at once;
 * the first sync runs behind it.
 */
export async function startServer({
  config,
  loadedFrom,
  dataDir,
  version,
  port = config.port,
  demo = false,
  // The demo never looks for a token.
  session = new GitHubSession(() =>
    demo ? Promise.resolve(null) : resolveToken({ env: process.env }),
  ),
  onError,
  webDir = builtPage(),
  conductor,
}: ServerOptions): Promise<Server> {
  const inMemory = demo || dataDir === ':memory:';
  if (!inMemory) mkdirSync(dataDir, { recursive: true });
  const db = openDatabase(inMemory ? ':memory:' : databaseFile(dataDir));
  // The demo never reads the user's own Conductor: it has a stand-in of its own, beside it.
  let standIn: DemoConductor | null = null;
  if (demo) {
    const startedAt = new Date();
    try {
      standIn = await startDemoConductor({ db, port: standInPort(port), startedAt });
      seedDemo(db, startedAt, systemTimeZone(), standIn.url);
    } catch (error) {
      await standIn?.close();
      db.close();
      throw error;
    }
  }
  // For the readers of the cache that do not load the configuration. The demo's seed left its own.
  const view = standIn === null ? configView(config) : demoConfigView(standIn.url);
  if (standIn === null) writeConfigView(db, view, new Date());

  const bus = new Bus<LiveEvent>();
  const lastSyncAt = readSyncState(db, LAST_SYNC_KEY);
  const scheduler = new Scheduler({
    tasks: standIn
      ? [demoTask(db, standIn)]
      : createSyncTasks({ db, config, session, ...(conductor && { conductor }) }),
    bus,
    budgets: () => session.budgets(),
    onSynced: (at) => {
      writeSyncState(db, LAST_SYNC_KEY, at.toISOString(), at);
    },
    lastSyncAt: typeof lastSyncAt === 'string' ? new Date(lastSyncAt) : null,
    conductor: () => conductorSyncStatus(db, view.conductor.url),
  });
  const live = {
    bus,
    status: () => scheduler.status(),
    syncNow: () => void scheduler.syncNow(),
  };

  let running: RunningServer;
  try {
    running = await listen(port, (actual) =>
      createApp({
        db,
        version,
        live,
        port: actual,
        webDir,
        agents: config.claude.enabled,
        // What the hook spoke of is in the transcript a moment later: read it now, not at the next round.
        onAgentEvent: () => void scheduler.runSoon('agents'),
        conductorHome: view.conductor.home,
        settings: () => ({
          // The demo lists the Conductor and neglect it uses, not the user's it ignores.
          settings:
            standIn === null
              ? listSettings(config, loadedFrom?.sources)
              : demoSettings(config, view, loadedFrom?.sources),
          file: loadedFrom?.file ?? null,
          // Only where the token was found. The token itself stays inside the session.
          token: demo ? 'demo' : (session.source() ?? 'none'),
          // How it stands, never the bot's token or the chat. The demo sends nothing.
          telegram: readTelegramStatus(db, !demo && config.telegram.enabled),
          // As the sync task left it, so a request never asks Conductor or the credential store.
          conductor: readConductorStatus(db, view.conductor.url),
          // Where the server looks for a secret, which is not always the browser's system.
          store: storeOf(process.platform),
          dataDir: inMemory ? null : dataDir,
          version,
        }),
        ...(onError && { onError }),
      }),
    );
  } catch (error) {
    await standIn?.close();
    db.close();
    throw error;
  }
  // Before the sync starts, so that the first thing it changes is compared with what was there.
  const stopTracking = trackNeeds({ db, bus, ...(onError && { onError }) });

  // A commit, a checkout or a push shows at once: git's own folders are watched, and a change starts the local scan.
  const watcher = demo
    ? null
    : new CloneWatcher({ onChange: () => void scheduler.runSoon('local') });
  const watchClones = () => watcher?.update(listClones(db).map((clone) => clone.path));
  const stopWatching = bus.subscribe((event) => {
    if (event.type === 'changed' && event.topics.includes('clones')) watchClones();
  });
  watchClones();
  scheduler.start();

  return {
    ...running,
    scheduler,
    close: async () => {
      scheduler.stop();
      stopWatching();
      watcher?.close();
      stopTracking();
      await running.close();
      await standIn?.close();
      // A sync that is still running finishes against a closed cache and fails quietly.
      db.close();
    },
  };
}
