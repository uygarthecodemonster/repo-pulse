import type { DatabaseSync } from 'node:sqlite';
import { inTransaction } from '../db/rows.js';
import type { GitHubClient } from './client.js';
import { readIfChanged } from './conditional.js';
import { eventsPath, mapEvent, saveEvents, type EventNode } from './events.js';

export interface EventSyncResult {
  checked: number;
  /** How many events were new to the cache. */
  added: number;
  /** The repositories that had new events. */
  changed: string[];
}

/**
 * Fetches the newest events of each given repository into the activity
 * feed. A repository where nothing happened answers 304 and costs nothing.
 */
export async function syncEvents(
  db: DatabaseSync,
  github: GitHubClient,
  repos: readonly string[],
  now: () => Date = () => new Date(),
): Promise<EventSyncResult> {
  const result: EventSyncResult = { checked: 0, added: 0, changed: [] };
  for (const repo of repos) {
    result.checked++;
    const read = await readIfChanged<unknown>(db, github, eventsPath(repo), now);
    if (read.status !== 'changed') continue;

    const nodes = Array.isArray(read.data) ? (read.data as (EventNode | null)[]) : [];
    const events = nodes
      .map((node) => (typeof node?.id === 'string' ? mapEvent(node, repo) : null))
      .filter((event) => event !== null);
    const added = inTransaction(db, () => {
      read.remember();
      return saveEvents(db, events);
    });
    if (added > 0) {
      result.added += added;
      result.changed.push(repo);
    }
  }
  return result;
}
