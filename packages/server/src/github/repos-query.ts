import type { Repository } from '@repo-pulse/shared';

/** The fields read for every repository, whichever query finds it. */
const REPO_FIELDS = `
  nameWithOwner
  name
  owner { login __typename }
  url
  description
  visibility
  isFork
  isArchived
  parent { nameWithOwner }
  defaultBranchRef { name }
  primaryLanguage { name }
  stargazerCount
  forkCount
  pushedAt
  pullRequests(states: OPEN) { totalCount }
  issues(states: OPEN) { totalCount }
`;

/** Every repository the user owns, collaborates on or reaches through an organisation, a page at a time. */
export const VIEWER_REPOS_QUERY = `
  query ViewerRepos($cursor: String) {
    viewer {
      login
      repositories(
        first: 50
        after: $cursor
        affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
        ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes { ${REPO_FIELDS} }
      }
    }
  }
`;

/** The repositories of one organisation the user asked to include. */
export const ORG_REPOS_QUERY = `
  query OrgRepos($login: String!, $cursor: String) {
    viewer { login }
    organization(login: $login) {
      repositories(first: 50, after: $cursor, orderBy: { field: PUSHED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes { ${REPO_FIELDS} }
      }
    }
  }
`;

/** One repository the user asked to include. */
export const ONE_REPO_QUERY = `
  query OneRepo($owner: String!, $name: String!) {
    viewer { login }
    repository(owner: $owner, name: $name) { ${REPO_FIELDS} }
  }
`;

/** A repository as GitHub's GraphQL API returns it for {@link REPO_FIELDS}. */
export interface RepoNode {
  nameWithOwner: string;
  name: string;
  owner: { login: string; __typename: string };
  url: string;
  description: string | null;
  visibility: string;
  isFork: boolean;
  isArchived: boolean;
  parent: { nameWithOwner: string } | null;
  defaultBranchRef: { name: string } | null;
  primaryLanguage: { name: string } | null;
  stargazerCount: number;
  forkCount: number;
  pushedAt: string | null;
  pullRequests: { totalCount: number };
  issues: { totalCount: number };
}

export interface RepoPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  /** A node is null when the token may not read that repository. */
  nodes: (RepoNode | null)[];
}

/** Turns one repository from GitHub into the cache's own shape. */
export function mapRepo(node: RepoNode, viewer: string, now: Date): Repository {
  const visibility = node.visibility.toLowerCase();
  return {
    id: node.nameWithOwner.toLowerCase(),
    owner: node.owner.login,
    name: node.name,
    url: node.url,
    description:
      node.description === null || node.description.trim() === '' ? null : node.description,
    visibility: visibility === 'public' || visibility === 'internal' ? visibility : 'private',
    relation:
      node.owner.login.toLowerCase() === viewer.toLowerCase()
        ? 'owner'
        : node.owner.__typename === 'Organization'
          ? 'organization'
          : 'collaborator',
    isFork: node.isFork,
    upstream: node.parent?.nameWithOwner ?? null,
    isArchived: node.isArchived,
    defaultBranch: node.defaultBranchRef?.name ?? null,
    language: node.primaryLanguage?.name ?? null,
    stars: node.stargazerCount,
    forks: node.forkCount,
    openPullRequests: node.pullRequests.totalCount,
    openIssues: node.issues.totalCount,
    pushedAt: node.pushedAt === null ? null : new Date(node.pushedAt).toISOString(),
    syncedAt: now.toISOString(),
  };
}
