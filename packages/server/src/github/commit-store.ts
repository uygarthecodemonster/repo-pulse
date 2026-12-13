import type { DatabaseSync } from 'node:sqlite';
import type { Commit } from '@repo-pulse/shared';
import { number, text, type Row } from '../db/rows.js';

/**
 * A commit of the user's as it is stored: with whether they also committed
 * it themselves, which only a break that ends on their own work asks. Said
 * of none, it is taken as theirs, as every stored commit once was.
 */
export interface StoredCommit extends Commit {
  committedByUser?: boolean;
}

/** Stores commits that are not there yet. Returns how many were new. */
export function saveCommits(db: DatabaseSync, commits: readonly StoredCommit[]): number {
  const save = db.prepare(
    `INSERT OR IGNORE INTO commits (repo, oid, at, additions, deletions, committed_by_user)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  let added = 0;
  for (const commit of commits) {
    const result = save.run(
      commit.repo,
      commit.oid,
      commit.at,
      commit.additions,
      commit.deletions,
      commit.committedByUser === false ? 0 : 1,
    );
    added += Number(result.changes);
  }
  return added;
}

/** The cached commits since a time, oldest first, of one repository or of all. */
export function listCommits(db: DatabaseSync, since: Date, repo: string | null = null): Commit[] {
  return db
    .prepare('SELECT * FROM commits WHERE at >= ? AND (? IS NULL OR repo = ?) ORDER BY at, oid')
    .all(since.toISOString(), repo, repo)
    .map((row: Row) => ({
      repo: text(row, 'repo') ?? '',
      oid: text(row, 'oid') ?? '',
      at: text(row, 'at') ?? '',
      additions: number(row, 'additions') ?? 0,
      deletions: number(row, 'deletions') ?? 0,
    }));
}

/**
 * Only when each commit since a time was made, in no order: all that
 * counting the days and weeks with a commit takes, at a fraction of the cost.
 */
export function listCommitTimes(db: DatabaseSync, since: Date): string[] {
  return db
    .prepare('SELECT at FROM commits WHERE at >= ?')
    .all(since.toISOString())
    .map((row: Row) => text(row, 'at') ?? '');
}

/** When the latest commit of a repository was made, and the latest the user also committed. */
export interface LatestCommit extends Pick<Commit, 'repo' | 'at'> {
  /** Null when someone else committed every one, as when they merged the user's pull requests. */
  selfCommittedAt: string | null;
}

/** The times of the latest cached commits in each repository, in no order. */
export function latestCommits(db: DatabaseSync): LatestCommit[] {
  return db
    .prepare(
      `SELECT repo, MAX(at) AS at, MAX(CASE WHEN committed_by_user = 1 THEN at END) AS self_at
       FROM commits GROUP BY repo`,
    )
    .all()
    .map((row: Row) => ({
      repo: text(row, 'repo') ?? '',
      at: text(row, 'at') ?? '',
      selfCommittedAt: text(row, 'self_at'),
    }));
}

/** Forgets the commits made before a time. */
export function removeCommitsBefore(db: DatabaseSync, before: Date): void {
  db.prepare('DELETE FROM commits WHERE at < ?').run(before.toISOString());
}
