import type {
  AgentSession,
  CloneFindings,
  Finding,
  Involvement,
  Issue,
  PullRequest,
  Repository,
  TrackedClone,
} from '@repo-pulse/shared';
import { mapRun, type RunNode } from '../github/ci-runs.js';
import { runNode } from '../github/ci.test-support.js';
import { mapRepo, type RepoNode } from '../github/repos-query.js';
import { repoNode } from '../github/repos.test-support.js';
import {
  mapIssue,
  mapPullRequest,
  type IssueNode,
  type PullRequestNode,
} from '../github/work-query.js';
import { issueNode, prNode } from '../github/work.test-support.js';

/** The moment the tests of the data layer take place: a Monday morning. */
export const NOW = new Date('2026-03-09T10:00:00.000Z');
export const VIEWER = 'rowan-vale';

const DAY = 24 * 60 * 60 * 1000;
/** The time a number of days before {@link NOW}, as text. */
export const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

const involved = (flags: Partial<Involvement>): Involvement => ({
  mine: false,
  reviewRequested: false,
  assigned: false,
  mentioned: false,
  reviewed: false,
  ...flags,
});

/** A pull request by the user, unless `involvement` says otherwise. */
export function pr(
  node: Partial<PullRequestNode> = {},
  involvement: Partial<Involvement> = { mine: true },
): PullRequest {
  const author = involvement.mine ? { login: VIEWER } : { login: 'imani-o' };
  return mapPullRequest(
    prNode({ author, updatedAt: daysAgo(1), ...node }),
    involved(involvement),
    NOW,
  );
}

export function issue(
  node: Partial<IssueNode> = {},
  involvement: Partial<Involvement> = { mine: true },
): Issue {
  return mapIssue(issueNode({ author: { login: VIEWER }, ...node }), involved(involvement), NOW);
}

export function repo(
  nameWithOwner = 'rowan-vale/atlas-cli',
  node: Partial<RepoNode> = {},
): Repository {
  const [owner = '', name = ''] = nameWithOwner.split('/');
  const typename = owner === VIEWER ? 'User' : 'Organization';
  return mapRepo(
    repoNode({
      nameWithOwner,
      name,
      owner: { login: owner, __typename: typename },
      url: `https://github.com/${nameWithOwner}`,
      ...node,
    }),
    VIEWER,
    NOW,
  );
}

export function run(node: Partial<RunNode> = {}, repoId = 'rowan-vale/atlas-cli') {
  return mapRun(runNode(node), repoId);
}

/** A clean clone of a GitHub repository, on `main`, in step with its upstream. */
/** An agent session as the page shows it: by default one at work in the clone of `atlas-cli`. */
export function agent(changes: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 'session-1',
    state: 'working',
    repo: 'rowan-vale/atlas-cli',
    name: 'atlas-cli',
    folder: 'C:\\code\\atlas-cli',
    branch: 'feature/search',
    startedAt: daysAgo(1),
    lastAt: NOW.toISOString(),
    waitingSince: null,
    activeSince: new Date(NOW.getTime() - 20 * 60_000).toISOString(),
    activeMs: 3_600_000,
    turns: 4,
    toolCalls: 31,
    tools: [{ name: 'Bash', count: 31 }],
    tokens: null,
    commits: 0,
    title: null,
    resume: 'claude --resume session-1',
    editor: 'vscode://file/C:/code/atlas-cli',
    mission: null,
    ...changes,
  };
}

export function clone(changes: Partial<TrackedClone> = {}): TrackedClone {
  return {
    path: 'C:\\code\\atlas-cli',
    name: 'atlas-cli',
    repoId: 'rowan-vale/atlas-cli',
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
    lastCommitAt: daysAgo(2),
    ownCommitAt: null,
    scannedAt: NOW.toISOString(),
    dirtySince: null,
    unpushedSince: null,
    ...changes,
  };
}

/** One thing preflight found. By default a credential, the kind that needs the user at once. */
export function finding(changes: Partial<Finding> = {}): Finding {
  return {
    rule: 'PF001',
    name: 'secret-token',
    severity: 'error',
    path: 'config/deploy.env',
    line: 3,
    message: 'AWS access key ID detected',
    fix: 'Remove the secret and load it from the environment.',
    secret: true,
    ...changes,
  };
}

/** What preflight found in the uncommitted work of one clone. */
export function cloneFindings(
  findings: Finding[] = [finding()],
  changes: Partial<CloneFindings> = {},
): CloneFindings {
  return {
    clone: 'C:\\code\\atlas-cli',
    repo: 'rowan-vale/atlas-cli',
    checkedAt: new Date(NOW.getTime() - 2 * 60_000).toISOString(),
    ok: true,
    findings,
    ...changes,
  };
}
