import type { IsoDateTime } from './time.js';

/** The state of one repository on this machine, as counts and names. No file name or content is kept. */
export interface LocalClone {
  /** The folder of the working tree. */
  path: string;
  /** The folder's own name. */
  name: string;
  /** The id of the GitHub repository this is a clone of, or null when it has none. */
  repoId: string | null;
  /** True when the repository has any remote at all. Without one, nothing here is backed up. */
  hasRemote: boolean;
  /** The branch that is checked out, or null when HEAD is detached. */
  branch: string | null;
  /** The branch it tracks, such as `origin/main`, or null. */
  upstream: string | null;
  /** Commits not yet on the upstream. Null when there is nothing to compare with. */
  ahead: number | null;
  /** Commits on the upstream that are not here. Null when there is nothing to compare with. */
  behind: number | null;
  /** Tracked files with uncommitted changes. */
  changed: number;
  /** Of those, files with changes staged for the next commit. */
  staged: number;
  /** Files in a merge conflict. */
  conflicted: number;
  /** Untracked files, and untracked folders counted once each. */
  untracked: number;
  stashes: number;
  /** Branches whose commits exist only on this machine. */
  unpushedBranches: string[];
  /** When the checked-out commit was made, or null in a repository with no commits. */
  lastCommitAt: IsoDateTime | null;
  /**
   * When the clone's own git identity (its `user.email`) last wrote and
   * committed a commit, on any of its branches or remote-tracking branches,
   * within a year and a week, by when it was written: not a merge of its
   * work that someone else made. Null when no identity is set,
   * or it made none. Kept from the last scan when it cannot be read. The
   * address itself is never kept.
   */
  ownCommitAt: IsoDateTime | null;
  /** When this state was read. */
  scannedAt: IsoDateTime;
}

/**
 * A clone as the cache knows it: its state, plus how long it has been in
 * that state. Git does not record when work became uncommitted or unpushed,
 * so these are the times repo-pulse first saw it.
 */
export interface TrackedClone extends LocalClone {
  /** When uncommitted or untracked work was first seen, or null when the working tree is clean. */
  dirtySince: IsoDateTime | null;
  /** When unpushed commits were first seen, or null when everything is pushed. */
  unpushedSince: IsoDateTime | null;
}
