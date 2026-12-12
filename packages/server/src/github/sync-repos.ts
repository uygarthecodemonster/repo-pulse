import type { DatabaseSync } from 'node:sqlite';
import type { Repository } from '@repo-pulse/shared';
import { writeSyncState } from '../db/sync-state.js';
import { GitHubError, type GitHubClient } from './client.js';
import { listRepos, replaceRepos } from './repo-store.js';
import {
  mapRepo,
  ONE_REPO_QUERY,
  ORG_REPOS_QUERY,
  VIEWER_REPOS_QUERY,
  type RepoNode,
  type RepoPage,
} from './repos-query.js';

export interface RepoSyncOptions {
  /** Extra organisations (`name`) and repositories (`owner/name`) from the configuration. */
  include: readonly string[];
  /** Repositories (`owner/name`) to leave out. */
  hide: readonly string[];
  showArchived: boolean;
  now?: () => Date;
}

export interface RepoSyncResult {
  /** The login of the signed-in user. */
  viewer: string;
  total: number;
  /** The ids of repositories that are new or differ from the last sync. */
  changed: string[];
  removed: number;
  /** Entries of `include` that GitHub could not find or would not show. */
  notFound: string[];
}

/** The key under which the signed-in user's login is kept, to tell "mine" from "theirs" later. */
export const VIEWER_KEY = 'github.viewer';

/** A safety stop: 100 pages of 50 is more repositories than one person works on. */
const MAX_PAGES = 100;

/**
 * Fetches every repository the user can see, plus what the configuration
 * adds, and replaces the cached list with it. If any part of the fetch
 * fails, the cache is left exactly as it was: a half-fetched list would make
 * repositories vanish from the dashboard.
 */
export async function syncRepos(
  db: DatabaseSync,
  github: GitHubClient,
  { include, hide, showArchived, now = () => new Date() }: RepoSyncOptions,
): Promise<RepoSyncResult> {
  const found = new Map<string, Repository>();
  const hidden = new Set(hide.map((name) => name.toLowerCase()));
  const add = (node: RepoNode | null, viewer: string) => {
    if (node === null) return;
    const repo = mapRepo(node, viewer, now());
    if (hidden.has(repo.id) || (repo.isArchived && !showArchived)) return;
    found.set(repo.id, repo);
  };

  let viewer = '';
  await eachPage(async (cursor) => {
    const data = await github.graphql<{ viewer: { login: string; repositories: RepoPage } }>(
      VIEWER_REPOS_QUERY,
      { cursor },
    );
    viewer = data.viewer.login;
    for (const node of data.viewer.repositories.nodes) add(node, viewer);
    return data.viewer.repositories.pageInfo;
  });

  const notFound: string[] = [];
  for (const entry of include) {
    try {
      const [owner, name] = entry.split('/');
      if (owner !== undefined && name !== undefined) {
        const data = await github.graphql<{ repository: RepoNode | null }>(ONE_REPO_QUERY, {
          owner,
          name,
        });
        add(data.repository, viewer);
      } else {
        await eachPage(async (cursor) => {
          const data = await github.graphql<{ organization: { repositories: RepoPage } | null }>(
            ORG_REPOS_QUERY,
            { login: entry, cursor },
          );
          if (data.organization === null) throw new GitHubError('graphql', 'No such organisation.');
          for (const node of data.organization.repositories.nodes) add(node, viewer);
          return data.organization.repositories.pageInfo;
        });
      }
    } catch (error) {
      // A name in the configuration that GitHub does not know is the user's to fix, not a failed sync.
      if (!(error instanceof GitHubError) || error.failure !== 'graphql') throw error;
      notFound.push(entry);
    }
  }

  const before = new Map(listRepos(db).map((repo) => [repo.id, fingerprint(repo)]));
  const repos = [...found.values()];
  const removed = replaceRepos(db, repos);
  writeSyncState(db, VIEWER_KEY, viewer, now());

  return {
    viewer,
    total: repos.length,
    changed: repos
      .filter((repo) => before.get(repo.id) !== fingerprint(repo))
      .map((repo) => repo.id)
      .sort(),
    removed,
    notFound,
  };
}

async function eachPage(
  fetchPage: (cursor: string | null) => Promise<RepoPage['pageInfo']>,
): Promise<void> {
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const info = await fetchPage(cursor);
    if (!info.hasNextPage || info.endCursor === null) return;
    cursor = info.endCursor;
  }
}

/** A repository as text, without the time it was fetched, so two fetches can be compared. */
function fingerprint(repo: Repository): string {
  return JSON.stringify({ ...repo, syncedAt: null });
}
