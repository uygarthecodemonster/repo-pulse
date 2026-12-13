import type { ProjectAside } from './aside.js';
import type { CiRun } from './ci.js';
import type { TrackedClone } from './clone.js';
import type { FeedEntry } from './feed.js';
import type { Health } from './health.js';
import type { Action, DoneItem, MovingItem, NeedItem } from './overview.js';
import type { Preflight } from './preflight.js';
import type { RepoRelation } from './repository.js';
import type { CheckState, Urgency } from './state.js';
import type { IsoDateTime } from './time.js';
import type { Issue, PullRequest } from './work.js';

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
  /** Until when the user set it aside, or null when they did not. */
  aside: Pick<ProjectAside, 'until'> | null;
}

/** `GET /api/v1/repos`: every repository and local-only clone. */
export interface RepoList {
  /** What needs the user first, then the lowest health. */
  repos: readonly RepoRow[];
}

/** `GET /api/v1/repos/<id>`: one repository in full. */
export interface RepoDetail {
  row: RepoRow;
  description: string | null;
  isArchived: boolean;
  /** The same three states as the overview, for this repository. */
  needs: readonly NeedItem[];
  moving: readonly MovingItem[];
  done: readonly DoneItem[];
  /** How many things here are snoozed or dismissed. */
  hidden: number;
  /** Why and until when the user set it aside, or null when they did not. */
  aside: Pick<ProjectAside, 'reason' | 'until'> | null;
  /**
   * The link to Conductor's page for a new mission here, or null when
   * Conductor is off or this is not a repository on GitHub.
   */
  sendTeam: string | null;
  /** The clones of this repository on this machine. */
  clones: readonly TrackedClone[];
  /** Whether preflight is there, and what it found in the uncommitted work of those clones. */
  preflight: Preflight;
  /** The open pull requests and issues here that involve the user, most recently updated first. */
  pullRequests: readonly PullRequest[];
  issues: readonly Issue[];
  /** Workflow runs, newest first. */
  runs: readonly CiRun[];
  /** What happened here lately, newest first. */
  feed: readonly FeedEntry[];
}
