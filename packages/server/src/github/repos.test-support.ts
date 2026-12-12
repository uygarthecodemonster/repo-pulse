import type { RepoNode } from './repos-query.js';

/** A repository the way GitHub returns it. Every name here is invented. */
export function repoNode(changes: Partial<RepoNode> = {}): RepoNode {
  return {
    nameWithOwner: 'rowan-vale/atlas-cli',
    name: 'atlas-cli',
    owner: { login: 'rowan-vale', __typename: 'User' },
    url: 'https://github.com/rowan-vale/atlas-cli',
    description: 'A command-line atlas',
    visibility: 'PUBLIC',
    isFork: false,
    isArchived: false,
    parent: null,
    defaultBranchRef: { name: 'main' },
    primaryLanguage: { name: 'Rust' },
    stargazerCount: 412,
    forkCount: 31,
    pushedAt: '2026-03-08T18:30:00Z',
    pullRequests: { totalCount: 3 },
    issues: { totalCount: 12 },
    ...changes,
  };
}
