import type { DatabaseSync } from 'node:sqlite';
import type { LocalClone, TrackedClone } from '@repo-pulse/shared';

type Row = Record<string, unknown>;

/** True when the clone has commits that exist only on this machine. */
function hasUnpushed(clone: LocalClone): boolean {
  return (clone.ahead ?? 0) > 0 || clone.unpushedBranches.length > 0;
}

/** True when the working tree holds work that is not in any commit. */
function isDirty(clone: LocalClone): boolean {
  return clone.changed > 0 || clone.untracked > 0;
}

/**
 * Stores the state of a clone, replacing what was known about that folder.
 * The time a state was first seen is carried over while the state lasts,
 * and cleared when it ends.
 */
export function saveClone(db: DatabaseSync, clone: LocalClone): TrackedClone {
  const previous = db
    .prepare('SELECT dirty_since, unpushed_since FROM clones WHERE path = ?')
    .get(clone.path);
  const since = (active: boolean, column: string) => {
    if (!active) return null;
    const earlier = previous?.[column];
    return typeof earlier === 'string' ? earlier : clone.scannedAt;
  };
  const tracked: TrackedClone = {
    ...clone,
    dirtySince: since(isDirty(clone), 'dirty_since'),
    unpushedSince: since(hasUnpushed(clone), 'unpushed_since'),
  };

  db.prepare(
    `INSERT OR REPLACE INTO clones (
       path, name, repo_id, has_remote, branch, upstream, ahead, behind, changed, staged,
       conflicted, untracked, stashes, unpushed_branches, last_commit_at, scanned_at,
       dirty_since, unpushed_since
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    tracked.path,
    tracked.name,
    tracked.repoId,
    tracked.hasRemote ? 1 : 0,
    tracked.branch,
    tracked.upstream,
    tracked.ahead,
    tracked.behind,
    tracked.changed,
    tracked.staged,
    tracked.conflicted,
    tracked.untracked,
    tracked.stashes,
    JSON.stringify(tracked.unpushedBranches),
    tracked.lastCommitAt,
    tracked.scannedAt,
    tracked.dirtySince,
    tracked.unpushedSince,
  );
  return tracked;
}

/** Every clone in the cache, ordered by folder. */
export function listClones(db: DatabaseSync): TrackedClone[] {
  return db.prepare('SELECT * FROM clones ORDER BY path').all().map(fromRow);
}

/** Forgets clones whose folder was not found by the latest scan, and returns how many. */
export function removeClonesExcept(db: DatabaseSync, paths: readonly string[]): number {
  const keep = new Set(paths);
  const gone = listClones(db).filter((clone) => !keep.has(clone.path));
  const remove = db.prepare('DELETE FROM clones WHERE path = ?');
  for (const clone of gone) remove.run(clone.path);
  return gone.length;
}

function fromRow(row: Row): TrackedClone {
  const text = (column: string) => {
    const value = row[column];
    return typeof value === 'string' ? value : null;
  };
  const count = (column: string) => {
    const value = row[column];
    return typeof value === 'number' ? value : null;
  };
  return {
    path: text('path') ?? '',
    name: text('name') ?? '',
    repoId: text('repo_id'),
    hasRemote: count('has_remote') === 1,
    branch: text('branch'),
    upstream: text('upstream'),
    ahead: count('ahead'),
    behind: count('behind'),
    changed: count('changed') ?? 0,
    staged: count('staged') ?? 0,
    conflicted: count('conflicted') ?? 0,
    untracked: count('untracked') ?? 0,
    stashes: count('stashes') ?? 0,
    unpushedBranches: JSON.parse(text('unpushed_branches') ?? '[]') as string[],
    lastCommitAt: text('last_commit_at'),
    scannedAt: text('scanned_at') ?? '',
    dirtySince: text('dirty_since'),
    unpushedSince: text('unpushed_since'),
  };
}
