import type { IssueNode, PullRequestNode } from './work-query.js';

/** A pull request the way GitHub returns it. Every name here is invented. */
export function prNode(changes: Partial<PullRequestNode> = {}): PullRequestNode {
  return {
    __typename: 'PullRequest',
    id: 'PR_kwDOexample482',
    number: 482,
    title: 'Migrate checkout form to server actions',
    url: 'https://github.com/tidewater/harbor-web/pull/482',
    isDraft: false,
    state: 'OPEN',
    createdAt: '2026-03-07T09:00:00Z',
    updatedAt: '2026-03-08T16:45:00Z',
    closedAt: null,
    mergedAt: null,
    headRefName: 'feat/server-actions',
    baseRefName: 'main',
    additions: 214,
    deletions: 96,
    changedFiles: 9,
    reviewDecision: 'REVIEW_REQUIRED',
    mergeable: 'MERGEABLE',
    repository: { nameWithOwner: 'tidewater/harbor-web' },
    author: { login: 'imani-o' },
    reviewRequests: { nodes: [{ requestedReviewer: { login: 'rowan-vale' } }] },
    latestReviews: { nodes: [] },
    reviewThreads: { nodes: [] },
    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
    comments: { totalCount: 0, nodes: [] },
    ...changes,
  };
}

/** An issue the way GitHub returns it. */
export function issueNode(changes: Partial<IssueNode> = {}): IssueNode {
  return {
    __typename: 'Issue',
    id: 'I_kwDOexample57',
    number: 57,
    title: 'Support config profiles per workspace',
    url: 'https://github.com/rowan-vale/atlas-cli/issues/57',
    state: 'OPEN',
    createdAt: '2026-03-01T08:00:00Z',
    updatedAt: '2026-03-08T12:00:00Z',
    closedAt: null,
    repository: { nameWithOwner: 'rowan-vale/atlas-cli' },
    author: { login: 'kasper-lund' },
    labels: { nodes: [{ name: 'enhancement', color: 'a2eeef' }] },
    assignees: { nodes: [{ login: 'rowan-vale' }] },
    comments: { totalCount: 0, nodes: [] },
    ...changes,
  };
}
