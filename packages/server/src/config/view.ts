import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '@repo-pulse/shared';
import { z } from 'zod';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { defaultConfig, loopbackOrigin, neglectEntry } from './schema.js';

/**
 * The part of the configuration that readers of the cache need. `rp`, the MCP
 * server and the need log open the cache without loading the configuration,
 * so the server leaves this view in the cache when it starts, and they all
 * read the same settings the page uses. It holds no secret.
 */
export interface ConfigView {
  conductor: Config['conductor'];
  neglect: Config['neglect'];
}

/** The key under which the server keeps the view. */
export const CONFIG_VIEW_KEY = 'config.view';

/** What the view says of a configuration. */
export function configView({
  conductor,
  neglect,
}: Pick<Config, 'conductor' | 'neglect'>): ConfigView {
  return {
    conductor: { url: conductor.url, home: conductor.home },
    neglect: { quietDays: neglect.quietDays, projects: [...neglect.projects] },
  };
}

/**
 * The view when the server has left none: Conductor off, no folder of its
 * own known, and neglect as it is by default. The demo starts from this too,
 * since it never uses the user's own settings for these.
 */
export function offView(): ConfigView {
  return configView({ conductor: { url: '', home: '' }, neglect: defaultConfig().neglect });
}

/** The view as it was written. Anything else in the cache is not trusted to be one. */
const stored = z.strictObject({
  conductor: z.strictObject({
    // Only ever off, or an address on this machine as the configuration allows it.
    url: z.string().refine((url) => url === '' || loopbackOrigin(url) === url),
    home: z.string().max(4096),
  }),
  neglect: z.strictObject({
    quietDays: z.number().int().min(0).max(365),
    projects: z.array(z.string().refine((entry) => neglectEntry(entry) !== null)).max(1000),
  }),
});

/** Leaves the view in the cache, for the readers that do not load the configuration. */
export function writeConfigView(db: DatabaseSync, view: ConfigView, now: Date): void {
  writeSyncState(db, CONFIG_VIEW_KEY, view, now);
}

/** The view the server left, or the view of nothing set when there is none or it cannot be read. */
export function readConfigView(db: DatabaseSync): ConfigView {
  const parsed = stored.safeParse(readSyncState(db, CONFIG_VIEW_KEY));
  return parsed.success ? parsed.data : offView();
}
