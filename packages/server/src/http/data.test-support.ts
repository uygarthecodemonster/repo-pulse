import type { DatabaseSync } from 'node:sqlite';
import { daysAgo, clone, NOW, pr, repo, VIEWER } from '../data/data.test-support.js';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { createApp, type AppOptions } from './app.js';
import { quietLive } from './live.test-support.js';

export const LOCAL = { host: '127.0.0.1:4242' };
/** The id of the need for the clone with unpushed work: it holds a Windows path. */
export const UNPUSHED = 'unpushed:C:\\code\\atlas-cli';

/**
 * An application over a small cache: one pull request with conflicts in
 * `tidewater/harbor-web`, and unpushed work in a clone of `rowan-vale/atlas-cli`.
 */
export function appWithData({ conductorHome }: Pick<AppOptions, 'conductorHome'> = {}): {
  db: DatabaseSync;
  live: ReturnType<typeof quietLive>;
  get: (path: string) => Promise<Response>;
  post: (path: string, body: unknown) => Promise<Response>;
} {
  const db = openDatabase(':memory:');
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  replaceRepos(db, [repo('tidewater/harbor-web'), repo('rowan-vale/atlas-cli')]);
  saveWork(db, [{ kind: 'pr', item: pr({ id: 'PR_1', mergeable: 'CONFLICTING' }) }]);
  // The cache takes the time of the first scan as the time the work became unpushed.
  saveClone(db, clone({ path: 'C:\\code\\atlas-cli', ahead: 2, scannedAt: daysAgo(2) }));
  const live = quietLive();
  const app = createApp({
    db,
    port: 4242,
    version: '1.2.3',
    live,
    now: () => NOW,
    timeZone: 'UTC',
    ...(conductorHome !== undefined && { conductorHome }),
  });
  return {
    db,
    live,
    get: async (path) => app.request(path, { headers: LOCAL }),
    post: async (path, body) =>
      app.request(path, {
        method: 'POST',
        headers: { ...LOCAL, 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
  };
}
