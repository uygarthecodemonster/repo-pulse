import type { IsoDateTime } from './time.js';

export type RepoVisibility = 'public' | 'private' | 'internal';

/** Why the user sees a repository: it is theirs, they were added to it, or it belongs to their organisation. */
export type RepoRelation = 'owner' | 'collaborator' | 'organization';

/** A repository on GitHub, as the cache knows it. */
export interface Repository {
  /** The lower-cased `owner/name`. Clones and items refer to a repository by this. */
  id: string;
  owner: string;
  name: string;
  url: string;
  description: string | null;
  visibility: RepoVisibility;
  relation: RepoRelation;
  isFork: boolean;
  /** For a fork: the `owner/name` it was forked from. */
  upstream: string | null;
  isArchived: boolean;
  defaultBranch: string | null;
  language: string | null;
  stars: number;
  forks: number;
  openPullRequests: number;
  openIssues: number;
  pushedAt: IsoDateTime | null;
  syncedAt: IsoDateTime;
}
