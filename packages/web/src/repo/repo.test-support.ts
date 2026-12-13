import type {
  CiRun,
  CloneFindings,
  Finding,
  Issue,
  PullRequest,
  RepoDetail,
  TrackedClone,
} from '@repo-pulse/shared';
import { repoRow, type RowOptions } from '../repos/repos.test-support';

const AT = '2026-03-12T10:00:00.000Z';

/** A pull request, for tests. Every name in it is invented. */
export function pullRequest(number: number, changes: Partial<PullRequest> = {}): PullRequest {
  const repo = changes.repo ?? 'tidewater/harbor-api';
  return {
    id: `pr-${number}`,
    repo,
    number,
    title: `Change ${number}`,
    url: `https://github.com/${repo}/pull/${number}`,
    author: 'rowan-vale',
    isDraft: false,
    state: 'open',
    createdAt: AT,
    updatedAt: AT,
    closedAt: null,
    headRef: `feat/change-${number}`,
    baseRef: 'main',
    additions: 40,
    deletions: 12,
    changedFiles: 3,
    reviewDecision: 'none',
    requestedReviewers: [],
    reviewRequests: [],
    reviews: [],
    mergeable: 'mergeable',
    checks: 'passing',
    commentCount: 0,
    lastComment: null,
    openThreads: 0,
    involvement: {
      mine: true,
      reviewRequested: false,
      assigned: false,
      mentioned: false,
      reviewed: false,
    },
    syncedAt: AT,
    ...changes,
  };
}

export function issue(number: number, changes: Partial<Issue> = {}): Issue {
  const repo = changes.repo ?? 'tidewater/harbor-api';
  return {
    id: `issue-${number}`,
    repo,
    number,
    title: `Problem ${number}`,
    url: `https://github.com/${repo}/issues/${number}`,
    author: 'imani-o',
    state: 'open',
    createdAt: AT,
    updatedAt: AT,
    closedAt: null,
    labels: [],
    assignees: [],
    commentCount: 0,
    lastComment: null,
    involvement: {
      mine: false,
      reviewRequested: false,
      assigned: true,
      mentioned: false,
      reviewed: false,
    },
    syncedAt: AT,
    ...changes,
  };
}

export function ciRun(id: number, changes: Partial<CiRun> = {}): CiRun {
  const repo = changes.repo ?? 'tidewater/harbor-api';
  return {
    id,
    repo,
    workflow: 'CI',
    branch: 'main',
    event: 'push',
    state: 'passing',
    conclusion: 'success',
    url: `https://github.com/${repo}/actions/runs/${id}`,
    actor: 'rowan-vale',
    startedAt: AT,
    updatedAt: AT,
    durationSeconds: 200,
    ...changes,
  };
}

/** One thing preflight found. By default a leftover debugger call, which blocks a commit. */
export function finding(changes: Partial<Finding> = {}): Finding {
  return {
    rule: 'PF004',
    name: 'debugger-statement',
    severity: 'error',
    path: 'src/orders.py',
    line: 41,
    message: "Debugger statement 'breakpoint'",
    fix: 'Remove the debugger call.',
    secret: false,
    ...changes,
  };
}

/** A credential, the kind of finding that needs the user at once. */
export const secret = (changes: Partial<Finding> = {}): Finding =>
  finding({
    rule: 'PF001',
    name: 'secret-token',
    path: 'config/deploy.env',
    line: 3,
    message: 'AWS access key ID detected',
    fix: 'Remove the secret and load it from the environment.',
    secret: true,
    ...changes,
  });

/** What preflight found in the clone of the tests. */
export function cloneFindings(
  findings: Finding[],
  changes: Partial<CloneFindings> = {},
): CloneFindings {
  return {
    clone: '/home/rowan/code/harbor-api',
    repo: 'tidewater/harbor-api',
    checkedAt: '2026-03-12T14:56:00.000Z',
    ok: true,
    findings,
    ...changes,
  };
}

export function clone(changes: Partial<TrackedClone> = {}): TrackedClone {
  return {
    path: '/home/rowan/code/harbor-api',
    name: 'harbor-api',
    repoId: 'tidewater/harbor-api',
    hasRemote: true,
    branch: 'main',
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: 0,
    staged: 0,
    conflicted: 0,
    untracked: 0,
    stashes: 0,
    unpushedBranches: [],
    lastCommitAt: AT,
    ownCommitAt: null,
    scannedAt: AT,
    dirtySince: null,
    unpushedSince: null,
    ...changes,
  };
}

/** Everything about one repository, for tests: quiet and empty unless told otherwise. */
export function repoDetail(
  id: string,
  changes: Partial<RepoDetail> = {},
  row: RowOptions = {},
): RepoDetail {
  return {
    row: repoRow(id, row),
    description: null,
    isArchived: false,
    needs: [],
    moving: [],
    done: [],
    hidden: 0,
    aside: null,
    sendTeam: null,
    clones: [],
    preflight: { state: 'ready', version: '0.3.0', clones: [] },
    pullRequests: [],
    issues: [],
    runs: [],
    feed: [],
    ...changes,
  };
}
