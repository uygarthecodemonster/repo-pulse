import type { DatabaseSync } from 'node:sqlite';
import { API_BASE, API_CONTRACT, type ApiError, type Meta } from '@repo-pulse/shared';
import { Hono } from 'hono';
import { LAST_SYNC_KEY, readSyncState } from '../db/sync-state.js';
import { securityHeaders } from '../security/headers.js';
import { localOnly, type LocalOnlyOptions } from '../security/local-only.js';
import { addDataRoutes } from './data.js';
import { addLiveRoutes, type LiveSource } from './live.js';
import { addPageRoutes } from './pages.js';
import { addSettingsRoutes, type SettingsSource } from './settings-routes.js';

export interface AppOptions extends LocalOnlyOptions {
  db: DatabaseSync;
  /** The version of repo-pulse, as reported to clients. */
  version: string;
  /** The sync, as the routes that keep a page up to date see it. */
  live: LiveSource;
  /** Told about errors a route did not handle. The response never carries their details. */
  onError?: (error: unknown) => void;
  /** The folder that holds the built page. Without one, only the API is served. */
  webDir?: string | null;
  /** The configuration in effect, for the settings page. Without it there is no such route. */
  settings?: SettingsSource;
  /** False when reading agent sessions is turned off. */
  agents?: boolean;
  /** Told when a hook in an agent said something. */
  onAgentEvent?: () => void;
  /** Conductor's home, whose worktrees say which team a session works for. */
  conductorHome?: string;
  /** The clock, for tests. */
  now?: () => Date;
  /** The time zone the user's days and weeks are counted in. By default the machine's. */
  timeZone?: string;
}

/**
 * The HTTP application. Every request passes the local-only check first, and
 * every response, refusals included, leaves with the security headers.
 */
export function createApp({
  db,
  version,
  live,
  onError,
  webDir = null,
  settings,
  agents,
  onAgentEvent,
  conductorHome,
  now,
  timeZone,
  ...local
}: AppOptions): Hono {
  const app = new Hono();
  app.use(securityHeaders());
  app.use(localOnly(local));

  app.get(`${API_BASE}/meta`, (c) => {
    const lastSyncAt = readSyncState(db, LAST_SYNC_KEY);
    return c.json<Meta>({
      name: 'repo-pulse',
      version,
      contract: API_CONTRACT,
      lastSyncAt: typeof lastSyncAt === 'string' ? lastSyncAt : null,
    });
  });

  addLiveRoutes(app, live);
  if (settings !== undefined) addSettingsRoutes(app, settings);
  addDataRoutes(app, {
    db,
    changed: (topics) => {
      live.bus.publish({ type: 'changed', topics });
    },
    ...(now && { now }),
    ...(timeZone !== undefined && { timeZone }),
    ...(agents !== undefined && { agents }),
    ...(onAgentEvent && { onAgentEvent }),
    ...(conductorHome !== undefined && { conductorHome }),
  });

  addPageRoutes(app, webDir);

  app.notFound((c) => c.json<ApiError>({ error: 'not_found' }, 404));
  app.onError((error, c) => {
    // An error message can quote anything, so it is reported here and never sent to the page.
    onError?.(error);
    return c.json<ApiError>({ error: 'internal' }, 500);
  });
  return app;
}
