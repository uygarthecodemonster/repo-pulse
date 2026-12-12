import type { Health } from './health.js';
import type { Action } from './overview.js';
import type { RepoRelation } from './repository.js';
import type { CheckState, Urgency } from './state.js';
import type { IsoDateTime } from './time.js';

/** The state of a repository's clone on this machine, as words and counts. */
export interface LocalState {
  path: string;
  branch: string | null;
  changed: number;
  untracked: number;
  /** Null when the branch has no upstream to compare with. */
  ahead: number | null;
  behind: number | null;
  stashes: number;
  unpushedBranches: number;
}

/** One row of the Repositories table: everything about a repository at a glance. */
export interface RepoRow {
  /** The lower-cased `owner/name`, or `local:` and a folder for a clone with no repository on GitHub. */
  id: string;
  owner: string | null;
  name: string;
  /** The repository on GitHub, or null for a local one. */
  url: string | null;
  relation: RepoRelation | 'local';
  isPrivate: boolean;
  isFork: boolean;
  /** For a fork: the `owner/name` it was forked from. */
  upstream: string | null;
  language: string | null;
  health: Health;
  /** How many things need the user here, and the most urgent of them. */
  needs: number;
  urgency: Urgency | null;
  /** The next step of the most urgent thing here. */
  action: Action | null;
  /** The user's commits in each of the last twelve weeks, oldest first. */
  activity: number[];
  openPullRequests: number;
  openIssues: number;
  /** The newest finished or running workflow run on the default branch. */
  ci: { state: CheckState; branch: string | null; url: string | null; at: IsoDateTime | null };
  /** The clone on this machine, or null when there is none. With several, the one changed last. */
  local: LocalState | null;
  lastActivityAt: IsoDateTime | null;
  stars: number;
}
