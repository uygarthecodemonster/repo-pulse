import type { IsoDateTime } from './time.js';

/**
 * The version of the local API. It is part of every path, so that other local
 * tools can depend on it. Adding a field does not change it; removing or
 * renaming one, or changing a meaning, does.
 */
export const API_CONTRACT = 1;

/** The path every API route starts with. */
export const API_BASE = `/api/v${API_CONTRACT}`;

/** `GET /api/v1/meta`: who is answering, and how fresh its data is. */
export interface Meta {
  name: 'repo-pulse';
  /** The version of repo-pulse that is running. */
  version: string;
  contract: typeof API_CONTRACT;
  /** When data was last fetched successfully, or null before the first sync. */
  lastSyncAt: IsoDateTime | null;
}

/** The body of every response that is not a success. */
export interface ApiError {
  error: 'forbidden' | 'not_found' | 'bad_request' | 'internal';
  /** For `forbidden`: which check refused the request. */
  reason?: string;
}

/** The body of `POST /api/v1/needs/snooze`. */
export interface SnoozeRequest {
  /** The id of the item to put away. */
  id: string;
  /** When it should come back. */
  until: IsoDateTime;
}

/** The body of `POST /api/v1/needs/dismiss` and of `POST /api/v1/needs/restore`. */
export interface NeedRequest {
  id: string;
}
