import {
  combineCheckStates,
  type CheckState,
  type Involvement,
  type Issue,
  type LastComment,
  type PullRequest,
  type Review,
} from '@repo-pulse/shared';

const LAST_COMMENT = `
  comments(last: 1) {
    totalCount
    nodes { author { login __typename } createdAt url bodyText }
  }
`;

const PR_FIELDS = `
  id
  number
  title
  url
  isDraft
  state
  createdAt
  updatedAt
  closedAt
  mergedAt
  headRefName
  baseRefName
  additions
  deletions
  changedFiles
  reviewDecision
  mergeable
  repository { nameWithOwner }
  author { login }
  reviewRequests(first: 20) {
    nodes { requestedReviewer { __typename ... on User { login } ... on Team { name } } }
  }
  timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 20) {
    nodes {
      ... on ReviewRequestedEvent {
        createdAt
        requestedReviewer { __typename ... on User { login } ... on Team { name } }
      }
    }
  }
  latestReviews(first: 20) { nodes { author { login } state submittedAt } }
  reviewThreads(first: 50) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
  ${LAST_COMMENT}
`;

const ISSUE_FIELDS = `
  id
  number
  title
  url
  state
  createdAt
  updatedAt
  closedAt
  repository { nameWithOwner }
  author { login }
  labels(first: 10) { nodes { name color } }
  assignees(first: 10) { nodes { login } }
  ${LAST_COMMENT}
`;

/**
 * Finds open pull requests and issues with GitHub's search, a page at a time.
 * `$q` is one of {@link SEARCHES}; the same query serves all of them.
 */
export const WORK_SEARCH_QUERY = `
  query WorkSearch($q: String!, $cursor: String) {
    search(query: $q, type: ISSUE, first: 50, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        __typename
        ... on PullRequest { ${PR_FIELDS} }
        ... on Issue { ${ISSUE_FIELDS} }
      }
    }
  }
`;

/** Reads pull requests and issues by id, to learn what became of the ones that left a search. */
export const WORK_NODES_QUERY = `
  query WorkNodes($ids: [ID!]!) {
    nodes(ids: $ids) {
      __typename
      ... on PullRequest { ${PR_FIELDS} }
      ... on Issue { ${ISSUE_FIELDS} }
    }
  }
`;

export interface WorkSearch {
  q: string;
  involvement: keyof Involvement;
}

/**
 * The searches that together find every open item that involves the user,
 * each with the kind of involvement it proves. `@me` is resolved by GitHub,
 * so the user's login is never part of a request.
 */
export const OPEN_SEARCHES: readonly WorkSearch[] = [
  { q: 'is:open is:pr review-requested:@me archived:false', involvement: 'reviewRequested' },
  { q: 'is:open is:pr author:@me archived:false', involvement: 'mine' },
  { q: 'is:open is:issue author:@me archived:false', involvement: 'mine' },
  { q: 'is:open assignee:@me archived:false', involvement: 'assigned' },
  { q: 'is:open mentions:@me archived:false', involvement: 'mentioned' },
  { q: 'is:open is:pr reviewed-by:@me -author:@me archived:false', involvement: 'reviewed' },
];

/** The searches that find what was merged or closed since a day, written as `YYYY-MM-DD`. */
export function endedSearches(since: string): WorkSearch[] {
  return [
    { q: `is:pr is:merged author:@me merged:>=${since}`, involvement: 'mine' },
    { q: `is:pr is:unmerged is:closed author:@me closed:>=${since}`, involvement: 'mine' },
    { q: `is:issue is:closed author:@me closed:>=${since}`, involvement: 'mine' },
    { q: `is:issue is:closed assignee:@me closed:>=${since}`, involvement: 'assigned' },
    { q: `is:pr is:closed reviewed-by:@me -author:@me closed:>=${since}`, involvement: 'reviewed' },
  ];
}

interface Actor {
  login: string;
  __typename?: string;
}

interface Reviewer {
  login?: string;
  name?: string;
}

interface CommentsNode {
  totalCount: number;
  nodes: ({ author: Actor | null; createdAt: string; url: string; bodyText: string } | null)[];
}

export interface PullRequestNode {
  __typename: 'PullRequest';
  id: string;
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  state: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  mergedAt: string | null;
  headRefName: string;
  baseRefName: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  reviewDecision: string | null;
  mergeable: string;
  repository: { nameWithOwner: string };
  author: Actor | null;
  reviewRequests: {
    nodes: ({ requestedReviewer: Reviewer | null } | null)[];
  };
  timelineItems?: {
    nodes: ({ createdAt?: string; requestedReviewer?: Reviewer | null } | null)[];
  };
  latestReviews: {
    nodes: ({ author: Actor | null; state: string; submittedAt: string | null } | null)[];
  };
  reviewThreads: { nodes: ({ isResolved: boolean } | null)[] };
  commits: { nodes: ({ commit: { statusCheckRollup: { state: string } | null } } | null)[] };
  comments: CommentsNode;
}

export interface IssueNode {
  __typename: 'Issue';
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  repository: { nameWithOwner: string };
  author: Actor | null;
  labels: { nodes: ({ name: string; color: string } | null)[] };
  assignees: { nodes: (Actor | null)[] };
  comments: CommentsNode;
}

/** Any node a search can return. Only pull requests and issues are read. */
export type WorkNode = PullRequestNode | IssueNode | { __typename: string } | null;

export interface WorkPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: WorkNode[];
}

/** The name shown for an account that no longer exists. */
const GHOST = 'ghost';
const EXCERPT_LENGTH = 140;

const iso = (date: string) => new Date(date).toISOString();
const orNull = (date: string | null) => (date === null ? null : iso(date));
const present = <T>(nodes: readonly (T | null)[]): T[] => nodes.filter((node) => node !== null);

function lastComment(comments: CommentsNode): LastComment | null {
  const comment = present(comments.nodes).at(-1);
  if (comment === undefined) return null;
  const text = comment.bodyText.replace(/\s+/g, ' ').trim();
  return {
    author: comment.author?.login ?? GHOST,
    at: iso(comment.createdAt),
    url: comment.url,
    excerpt:
      text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…` : text,
    byBot: comment.author?.__typename === 'Bot',
  };
}

const reviewerName = (reviewer: Reviewer | null | undefined) => reviewer?.login ?? reviewer?.name;

const REVIEW_STATES: Record<string, Review['state']> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes-requested',
  COMMENTED: 'commented',
  DISMISSED: 'dismissed',
  PENDING: 'pending',
};

const DECISIONS: Record<string, PullRequest['reviewDecision']> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'changes-requested',
  REVIEW_REQUIRED: 'review-required',
};

/** GitHub's five roll-up states, as the four this product shows. */
const CHECKS: Record<string, CheckState> = {
  SUCCESS: 'passing',
  FAILURE: 'failing',
  ERROR: 'failing',
  PENDING: 'running',
  EXPECTED: 'running',
};

export function mapPullRequest(
  node: PullRequestNode,
  involvement: Involvement,
  now: Date,
): PullRequest {
  const rollups = present(node.commits.nodes).map(
    (entry) => entry.commit.statusCheckRollup?.state ?? '',
  );
  return {
    id: node.id,
    repo: node.repository.nameWithOwner.toLowerCase(),
    number: node.number,
    title: node.title,
    url: node.url,
    author: node.author?.login ?? GHOST,
    isDraft: node.isDraft,
    state: node.state === 'MERGED' ? 'merged' : node.state === 'CLOSED' ? 'closed' : 'open',
    createdAt: iso(node.createdAt),
    updatedAt: iso(node.updatedAt),
    closedAt: orNull(node.mergedAt ?? node.closedAt),
    headRef: node.headRefName,
    baseRef: node.baseRefName,
    additions: node.additions,
    deletions: node.deletions,
    changedFiles: node.changedFiles,
    reviewDecision: DECISIONS[node.reviewDecision ?? ''] ?? 'none',
    requestedReviewers: present(node.reviewRequests.nodes)
      .map((request) => reviewerName(request.requestedReviewer))
      .filter((name) => name !== undefined),
    reviewRequests: present(node.timelineItems?.nodes ?? []).flatMap((request) => {
      const reviewer = reviewerName(request.requestedReviewer);
      return reviewer === undefined || request.createdAt === undefined
        ? []
        : [{ reviewer, at: iso(request.createdAt) }];
    }),
    reviews: present(node.latestReviews.nodes).map((review) => ({
      author: review.author?.login ?? GHOST,
      state: REVIEW_STATES[review.state] ?? 'commented',
      at: orNull(review.submittedAt),
    })),
    mergeable:
      node.mergeable === 'MERGEABLE'
        ? 'mergeable'
        : node.mergeable === 'CONFLICTING'
          ? 'conflicting'
          : 'unknown',
    checks: combineCheckStates(rollups.map((state) => CHECKS[state] ?? 'none')),
    commentCount: node.comments.totalCount,
    lastComment: lastComment(node.comments),
    openThreads: present(node.reviewThreads.nodes).filter((thread) => !thread.isResolved).length,
    involvement,
    syncedAt: now.toISOString(),
  };
}

export function mapIssue(node: IssueNode, involvement: Involvement, now: Date): Issue {
  return {
    id: node.id,
    repo: node.repository.nameWithOwner.toLowerCase(),
    number: node.number,
    title: node.title,
    url: node.url,
    author: node.author?.login ?? GHOST,
    state: node.state === 'CLOSED' ? 'closed' : 'open',
    createdAt: iso(node.createdAt),
    updatedAt: iso(node.updatedAt),
    closedAt: orNull(node.closedAt),
    labels: present(node.labels.nodes).map(({ name, color }) => ({ name, color })),
    assignees: present(node.assignees.nodes).map((assignee) => assignee.login),
    commentCount: node.comments.totalCount,
    lastComment: lastComment(node.comments),
    involvement,
    syncedAt: now.toISOString(),
  };
}
