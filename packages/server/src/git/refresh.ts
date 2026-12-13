import type { DatabaseSync } from 'node:sqlite';
import type { TrackedClone } from '@repo-pulse/shared';
import { listClones, removeClonesExcept, saveClone } from './clone-store.js';
import { readClone } from './read-clone.js';
import { GitError, type GitFailure } from './run.js';
import { scanForClones } from './scan.js';

export interface RefreshOptions {
  roots: readonly string[];
  maxDepth: number;
  /** Folders whose clones are not the user's, such as Conductor's home. They are never scanned. */
  skip?: readonly string[];
  now?: () => Date;
  /** How many clones are read at the same time. Each read starts a few git processes. */
  concurrency?: number;
}

export interface RefreshResult {
  /** How many clones are in the cache after the refresh. */
  total: number;
  /** The folders whose state differs from the last refresh, new ones included. */
  changed: string[];
  /** The folders that were in the cache and are no longer on disk. */
  removed: number;
  /** Clones that were found and could not be read. What was known about them is kept. */
  failed: { path: string; failure: GitFailure }[];
  missingRoots: string[];
}

/**
 * Brings the cache in line with the disk: finds the clones, reads each one,
 * stores it, and forgets the ones that are gone. One clone that cannot be
 * read never stops the others.
 */
export async function refreshClones(
  db: DatabaseSync,
  { roots, maxDepth, skip = [], now = () => new Date(), concurrency = 4 }: RefreshOptions,
): Promise<RefreshResult> {
  const { clones: found, missingRoots } = await scanForClones(roots, maxDepth, skip);
  const before = new Map(listClones(db).map((clone) => [clone.path, clone]));
  const result: RefreshResult = { total: 0, changed: [], removed: 0, failed: [], missingRoots };

  const queue = [...found];
  const worker = async () => {
    for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
      try {
        const known = before.get(dir);
        const saved = saveClone(db, await readClone(dir, now(), known?.ownCommitAt ?? null));
        if (known === undefined || fingerprint(known) !== fingerprint(saved)) {
          result.changed.push(dir);
        }
      } catch (error) {
        if (!(error instanceof GitError)) throw error;
        result.failed.push({ path: dir, failure: error.failure });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  result.removed = removeClonesExcept(db, found);
  result.total = listClones(db).length;
  result.changed.sort();
  result.failed.sort((a, b) => a.path.localeCompare(b.path));
  return result;
}

/** A clone's state as text, without the time it was read, so two readings can be compared. */
function fingerprint(clone: TrackedClone): string {
  return JSON.stringify({ ...clone, scannedAt: null });
}
