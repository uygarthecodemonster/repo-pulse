import type { IsoDateTime } from './time.js';

/** One commit by the user. Only what the statistics count is kept: no message, no file names. */
export interface Commit {
  /** The id of its repository: the lower-cased `owner/name`, or a local clone's key. */
  repo: string;
  /** The commit's hash. */
  oid: string;
  at: IsoDateTime;
  additions: number;
  deletions: number;
}
