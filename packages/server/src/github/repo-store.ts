import type { DatabaseSync } from 'node:sqlite';
import type { Repository, RepoRelation, RepoVisibility } from '@repo-pulse/shared';
import { flag, inTransaction, number, text, type Row } from '../db/rows.js';

/**
 * Replaces the cached repositories with the given list, in one transaction:
 * a reader sees the old list or the new one, never half of each. Returns how
 * many repositories were dropped because they are no longer in the list.
 */
export function replaceRepos(db: DatabaseSync, repos: readonly Repository[]): number {
  return inTransaction(db, () => {
    const keep = new Set(repos.map((repo) => repo.id));
    const gone = listRepos(db).filter((repo) => !keep.has(repo.id));
    const remove = db.prepare('DELETE FROM repos WHERE id = ?');
    for (const repo of gone) remove.run(repo.id);

    const save = db.prepare(
      `INSERT OR REPLACE INTO repos (
         id, owner, name, url, description, visibility, relation, is_fork, upstream, is_archived,
         default_branch, language, stars, forks, open_prs, open_issues, pushed_at, synced_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const repo of repos) {
      save.run(
        repo.id,
        repo.owner,
        repo.name,
        repo.url,
        repo.description,
        repo.visibility,
        repo.relation,
        repo.isFork ? 1 : 0,
        repo.upstream,
        repo.isArchived ? 1 : 0,
        repo.defaultBranch,
        repo.language,
        repo.stars,
        repo.forks,
        repo.openPullRequests,
        repo.openIssues,
        repo.pushedAt,
        repo.syncedAt,
      );
    }
    return gone.length;
  });
}

/** Every cached repository, ordered by id. */
export function listRepos(db: DatabaseSync): Repository[] {
  return db.prepare('SELECT * FROM repos ORDER BY id').all().map(fromRow);
}

function fromRow(row: Row): Repository {
  return {
    id: text(row, 'id') ?? '',
    owner: text(row, 'owner') ?? '',
    name: text(row, 'name') ?? '',
    url: text(row, 'url') ?? '',
    description: text(row, 'description'),
    visibility: (text(row, 'visibility') ?? 'private') as RepoVisibility,
    relation: (text(row, 'relation') ?? 'collaborator') as RepoRelation,
    isFork: flag(row, 'is_fork'),
    upstream: text(row, 'upstream'),
    isArchived: flag(row, 'is_archived'),
    defaultBranch: text(row, 'default_branch'),
    language: text(row, 'language'),
    stars: number(row, 'stars') ?? 0,
    forks: number(row, 'forks') ?? 0,
    openPullRequests: number(row, 'open_prs') ?? 0,
    openIssues: number(row, 'open_issues') ?? 0,
    pushedAt: text(row, 'pushed_at'),
    syncedAt: text(row, 'synced_at') ?? '',
  };
}
