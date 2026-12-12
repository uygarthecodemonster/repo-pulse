import type { IsoDateTime } from './time.js';

/** The kinds of entries in the activity feed. */
export const FEED_KINDS = [
  'push',
  'pr-opened',
  'pr-merged',
  'pr-closed',
  'issue-opened',
  'issue-closed',
  'comment',
  'review',
  'review-comment',
  'release',
  'ci',
] as const;
export type FeedKind = (typeof FEED_KINDS)[number];

/** One thing that happened in a repository. */
export interface FeedEvent {
  id: string;
  kind: FeedKind;
  /** The id of its repository: the lower-cased `owner/name`. */
  repo: string;
  /** The login of who did it. */
  actor: string;
  at: IsoDateTime;
  /** What it happened to: a branch, a pull request's title, a release's name. */
  title: string;
  /** The number of the pull request or issue, when there is one. */
  number: number | null;
  /** A short line of plain text: the first words of a comment, or a review's verdict. */
  detail: string | null;
  url: string;
}
