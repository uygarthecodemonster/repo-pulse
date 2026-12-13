import type { DatabaseSync } from 'node:sqlite';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { GitHubError, type GitHubClient } from './client.js';
import { removeCommitsBefore, saveCommits, type StoredCommit } from './commit-store.js';
import { eachPage, type PageInfo } from './pages.js';

export const VIEWER_ID_QUERY = `query ViewerId { viewer { id } }`;

/**
 * The user's own commits on a repository's default branch since a time: the
 * same rule GitHub uses for its contribution graph. Only numbers are asked
 * for, and who committed each one, which is compared with the user and not
 * kept: a squash or rebase merge of the user's pull request by someone else
 * is the user's by author too, dated when it was merged.
 */
export const COMMITS_QUERY = `
  query RepoCommits($owner: String!, $name: String!, $author: ID!, $since: GitTimestamp!, $cursor: String) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef {
        target {
          ... on Commit {
            history(first: 100, after: $cursor, since: $since, author: { id: $author }) {
              pageInfo { hasNextPage endCursor }
              nodes { oid committedDate additions deletions committer { user { id } } }
            }
          }
        }
      }
    }
  }
`;

interface CommitsData {
  repository: {
    defaultBranchRef: {
      target: {
        history?: {
          pageInfo: PageInfo;
          nodes: ({
            oid: string;
            committedDate: string;
            additions: number;
            deletions: number;
            /** No user when the address is no GitHub account's. */
            committer: { user: { id: string } | null } | null;
          } | null)[];
        };
      } | null;
    } | null;
  } | null;
}

export interface CommitSyncResult {
  checked: number;
  /** How many commits were new to the cache. */
  added: number;
  /** The repositories that gained commits. */
  changed: string[];
}

/** The key under which the time of a repository's last commit sync is kept. */
export function commitsSyncedKey(repo: string): string {
  return `commits.syncedAt:${repo}`;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Fetches the user's commits in each given repository since `since`. A
 * repository that was synced before is only asked for what is new, with a
 * day of overlap, so a regular sync is one small request per repository.
 */
export async function syncCommits(
  db: DatabaseSync,
  github: GitHubClient,
  repos: readonly string[],
  since: Date,
  now: () => Date = () => new Date(),
): Promise<CommitSyncResult> {
  const result: CommitSyncResult = { checked: 0, added: 0, changed: [] };
  if (repos.length === 0) return result;
  const { viewer } = await github.graphql<{ viewer: { id: string } }>(VIEWER_ID_QUERY);

  for (const repo of repos) {
    const [owner = '', name = ''] = repo.split('/');
    const startedAt = now();
    const syncedAt = readSyncState(db, commitsSyncedKey(repo));
    const from =
      typeof syncedAt === 'string'
        ? new Date(Math.max(since.getTime(), new Date(syncedAt).getTime() - DAY))
        : since;
    const commits: StoredCommit[] = [];
    result.checked++;
    try {
      await eachPage(async (cursor) => {
        const data = await github.graphql<CommitsData>(COMMITS_QUERY, {
          owner,
          name,
          author: viewer.id,
          since: from.toISOString(),
          cursor,
        });
        // An empty repository has no default branch, and so no history.
        const history = data.repository?.defaultBranchRef?.target?.history;
        if (history === undefined) return { hasNextPage: false, endCursor: null };
        for (const node of history.nodes) {
          if (node === null) continue;
          commits.push({
            repo,
            oid: node.oid,
            at: new Date(node.committedDate).toISOString(),
            additions: node.additions,
            deletions: node.deletions,
            // GitHub commits what is merged or edited through it itself, as "web-flow".
            committedByUser: node.committer?.user?.id === viewer.id,
          });
        }
        return history.pageInfo;
      });
    } catch (error) {
      // One repository that cannot be read must not stop the statistics of the others.
      if (!(error instanceof GitHubError) || error.failure !== 'graphql') throw error;
      continue;
    }
    const added = saveCommits(db, commits);
    writeSyncState(db, commitsSyncedKey(repo), startedAt.toISOString(), startedAt);
    if (added > 0) {
      result.added += added;
      result.changed.push(repo);
    }
  }
  removeCommitsBefore(db, since);
  return result;
}
