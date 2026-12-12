import type { DatabaseSync } from 'node:sqlite';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { inTransaction } from '../db/rows.js';
import { listRuns, mapRun, runsPath, saveRuns, type RunsResponse } from './ci-runs.js';
import { GitHubError, type GitHubClient } from './client.js';

export interface CiSyncResult {
  /** How many repositories were asked about. */
  checked: number;
  /** The repositories whose runs differ from what was cached. */
  changed: string[];
  /** The repositories whose runs cannot be read, for example because Actions is turned off. */
  unreadable: string[];
}

/** The key under which the ETag of a REST path is remembered. */
export function etagKey(path: string): string {
  return `etag:${path}`;
}

/**
 * Fetches the newest workflow runs of each given repository. Every request
 * carries the ETag from last time, so a repository where nothing ran costs
 * nothing from the rate limit.
 */
export async function syncCiRuns(
  db: DatabaseSync,
  github: GitHubClient,
  repos: readonly string[],
  now: () => Date = () => new Date(),
): Promise<CiSyncResult> {
  const result: CiSyncResult = { checked: 0, changed: [], unreadable: [] };
  for (const repo of repos) {
    const path = runsPath(repo);
    const etag = readSyncState(db, etagKey(path));
    result.checked++;
    try {
      const response = await github.rest<RunsResponse>(
        path,
        typeof etag === 'string' ? etag : null,
      );
      if (!response.changed) continue;

      const runs = (response.data.workflow_runs ?? []).map((node) => mapRun(node, repo));
      const before = JSON.stringify(listRuns(db, repo).slice(0, runs.length));
      inTransaction(db, () => {
        saveRuns(db, runs);
        if (response.etag !== null) writeSyncState(db, etagKey(path), response.etag, now());
      });
      if (JSON.stringify(listRuns(db, repo).slice(0, runs.length)) !== before)
        result.changed.push(repo);
    } catch (error) {
      if (!(error instanceof GitHubError) || error.failure !== 'not-found') throw error;
      result.unreadable.push(repo);
    }
  }
  return result;
}
