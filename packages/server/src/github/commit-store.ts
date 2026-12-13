import type { DatabaseSync } from 'node:sqlite';
import type { Commit } from '@repo-pulse/shared';
import { number, text, type Row } from '../db/rows.js';

/** Stores commits that are not there yet. Returns how many were new. */
export function saveCommits(db: DatabaseSync, commits: readonly Commit[]): number {
  const save = db.prepare(
    'INSERT OR IGNORE INTO commits (repo, oid, at, additions, deletions) VALUES (?, ?, ?, ?, ?)',
  );
  let added = 0;
  for (const commit of commits) {
    const result = save.run(commit.repo, commit.oid, commit.at, commit.additions, commit.deletions);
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

/** The time of the latest cached commit in each repository, in no order. */
export function latestCommits(db: DatabaseSync): Pick<Commit, 'repo' | 'at'>[] {
  return db
    .prepare('SELECT repo, MAX(at) AS at FROM commits GROUP BY repo')
    .all()
    .map((row: Row) => ({ repo: text(row, 'repo') ?? '', at: text(row, 'at') ?? '' }));
}

/** Forgets the commits made before a time. */
export function removeCommitsBefore(db: DatabaseSync, before: Date): void {
  db.prepare('DELETE FROM commits WHERE at < ?').run(before.toISOString());
}
