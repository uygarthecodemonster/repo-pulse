import type { DatabaseSync } from 'node:sqlite';
import type { LocalClone, TrackedClone } from '@repo-pulse/shared';
import { flag, number, text, type Row } from '../db/rows.js';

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
       conflicted, untracked, stashes, unpushed_branches, last_commit_at, own_commit_at,
       scanned_at, dirty_since, unpushed_since
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    tracked.ownCommitAt,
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
  return {
    path: text(row, 'path') ?? '',
    name: text(row, 'name') ?? '',
    repoId: text(row, 'repo_id'),
    hasRemote: flag(row, 'has_remote'),
    branch: text(row, 'branch'),
    upstream: text(row, 'upstream'),
    ahead: number(row, 'ahead'),
    behind: number(row, 'behind'),
    changed: number(row, 'changed') ?? 0,
    staged: number(row, 'staged') ?? 0,
    conflicted: number(row, 'conflicted') ?? 0,
    untracked: number(row, 'untracked') ?? 0,
    stashes: number(row, 'stashes') ?? 0,
    unpushedBranches: JSON.parse(text(row, 'unpushed_branches') ?? '[]') as string[],
    lastCommitAt: text(row, 'last_commit_at'),
    ownCommitAt: text(row, 'own_commit_at'),
    scannedAt: text(row, 'scanned_at') ?? '',
    dirtySince: text(row, 'dirty_since'),
    unpushedSince: text(row, 'unpushed_since'),
  };
}
