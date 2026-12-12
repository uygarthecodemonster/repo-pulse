import type { DatabaseSync } from 'node:sqlite';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { GitHubError, type GitHubClient } from './client.js';

export type ConditionalRead<T> =
  /** New data. Call `remember` once it is stored, so that a failed store is fetched again. */
  | { status: 'changed'; data: T; remember: () => void }
  /** Nothing changed since last time, and the request cost nothing from the rate limit. */
  | { status: 'same' }
  /** GitHub will not show this to the user, for example because the feature is turned off. */
  | { status: 'unreadable' };

/** The key under which the ETag of a REST path is remembered. */
export function etagKey(path: string): string {
  return `etag:${path}`;
}

/** Reads a REST path, sending the ETag from last time so that an unchanged answer is free. */
export async function readIfChanged<T>(
  db: DatabaseSync,
  github: GitHubClient,
  path: string,
  now: () => Date,
): Promise<ConditionalRead<T>> {
  const etag = readSyncState(db, etagKey(path));
  try {
    const response = await github.rest<T>(path, typeof etag === 'string' ? etag : null);
    if (!response.changed) return { status: 'same' };
    return {
      status: 'changed',
      data: response.data,
      remember: () => {
        if (response.etag !== null) writeSyncState(db, etagKey(path), response.etag, now());
      },
    };
  } catch (error) {
    if (!(error instanceof GitHubError) || error.failure !== 'not-found') throw error;
    return { status: 'unreadable' };
  }
}
