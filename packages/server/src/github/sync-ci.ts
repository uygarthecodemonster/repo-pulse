import type { DatabaseSync } from 'node:sqlite';
import { inTransaction } from '../db/rows.js';
import { listRuns, mapRun, runsPath, saveRuns, type RunsResponse } from './ci-runs.js';
import type { GitHubClient } from './client.js';
import { readIfChanged } from './conditional.js';

export interface CiSyncResult {
  /** How many repositories were asked about. */
  checked: number;
  /** The repositories whose runs differ from what was cached. */
  changed: string[];
  /** The repositories whose runs cannot be read, for example because Actions is turned off. */
  unreadable: string[];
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
    result.checked++;
    const read = await readIfChanged<RunsResponse>(db, github, runsPath(repo), now);
    if (read.status === 'unreadable') result.unreadable.push(repo);
    if (read.status !== 'changed') continue;

    const runs = (read.data.workflow_runs ?? []).map((node) => mapRun(node, repo));
    const before = JSON.stringify(listRuns(db, repo).slice(0, runs.length));
    inTransaction(db, () => {
      saveRuns(db, runs);
      read.remember();
    });
    if (JSON.stringify(listRuns(db, repo).slice(0, runs.length)) !== before)
      result.changed.push(repo);
  }
  return result;
}
