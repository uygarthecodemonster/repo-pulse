import type { CheckState } from './state.js';
import type { IsoDateTime } from './time.js';

/** The newest comment on a pull request or an issue. The text is cut short and never formatted. */
export interface LastComment {
  author: string;
  at: IsoDateTime;
  url: string;
  /** The first words of the comment, as plain text. */
  excerpt: string;
  /** True when a program wrote it, such as a CI bot. A bot's comment is not a question to answer. */
  byBot: boolean;
}

/** One request for a review, with when it was made. */
export interface ReviewRequest {
  /** The login of a person, or the name of a team. */
  reviewer: string;
  at: IsoDateTime;
}

/** What reviewers have decided about a pull request, taken together. */
export type ReviewDecision = 'approved' | 'changes-requested' | 'review-required' | 'none';

/** Whether a pull request can be merged into its base branch as it stands. */
export type Mergeable = 'mergeable' | 'conflicting' | 'unknown';

export interface Review {
  author: string;
  state: 'approved' | 'changes-requested' | 'commented' | 'dismissed' | 'pending';
  at: IsoDateTime | null;
}

/** How a pull request or an issue involves the signed-in user. More than one can be true. */
export interface Involvement {
  /** The user opened it. */
  mine: boolean;
  /** A review was requested from the user. Always false for an issue. */
  reviewRequested: boolean;
  /** It is assigned to the user. */
  assigned: boolean;
  /** The user is mentioned in it. */
  mentioned: boolean;
  /** The user reviewed it. Always false for an issue. */
  reviewed: boolean;
}

/** Whether a pull request or an issue is still open, and how it ended if not. An issue is never `merged`. */
export type WorkItemState = 'open' | 'merged' | 'closed';

/** A pull request that involves the user: an open one, or one that ended lately. */
export interface PullRequest {
  /** GitHub's own id for it, which stays the same if it is renamed or moved. */
  id: string;
  /** The id of its repository: the lower-cased `owner/name`. */
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  isDraft: boolean;
  state: WorkItemState;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** When it was merged or closed. */
  closedAt: IsoDateTime | null;
  headRef: string;
  baseRef: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  reviewDecision: ReviewDecision;
  /** Logins of people, and names of teams, a review was requested from. */
  requestedReviewers: string[];
  /** The latest requests for a review, oldest first, which say how long each reviewer has been asked. */
  reviewRequests: ReviewRequest[];
  /** Each reviewer's latest review. */
  reviews: Review[];
  mergeable: Mergeable;
  checks: CheckState;
  commentCount: number;
  lastComment: LastComment | null;
  /** Review threads that are not resolved. */
  openThreads: number;
  involvement: Involvement;
  syncedAt: IsoDateTime;
}

export interface Label {
  name: string;
  /** Six hex digits, without the `#`. Shown as a small swatch, never as the label's background. */
  color: string;
}

/** An issue that involves the user: an open one, or one that was closed lately. */
export interface Issue {
  id: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  state: WorkItemState;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** When it was merged or closed. */
  closedAt: IsoDateTime | null;
  labels: Label[];
  assignees: string[];
  commentCount: number;
  lastComment: LastComment | null;
  involvement: Involvement;
  syncedAt: IsoDateTime;
}

/** An open pull request, as short as a list to jump from needs it. */
export interface PullSummary {
  id: string;
  /** The id of its repository: the lower-cased `owner/name`. */
  repo: string;
  number: number;
  title: string;
  url: string;
  author: string;
  isDraft: boolean;
  /** The user opened it. */
  mine: boolean;
}

/** `GET /api/v1/pulls`: the open pull requests that involve the user, most recently updated first. */
export interface PullList {
  pulls: readonly PullSummary[];
}
