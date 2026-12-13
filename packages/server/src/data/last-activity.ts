import type { Commit, IsoDateTime, Mission, PullRequest, TrackedClone } from '@repo-pulse/shared';
import { folderKey, sessionPlacer, type Placing } from './agent-sessions.js';
import { cloneRepoId } from './needs.js';

/*
 * When the user last worked on each project, from their own work only.
 * A push to GitHub is not that: bots and other people push too, and a
 * project the user left would look busy for every update a bot made. Nor
 * is the commit a clone with a remote has checked out, which moves with
 * every pull, unless it is not on the remote yet. A commit the clone's own
 * git identity wrote is, on whichever branch it is: work pushed to a
 * branch with no pull request yet is the user's too. Setting a project
 * aside ends on this, and a project is raised as gone quiet on it, so
 * what anyone else does must not count.
 * Two things do, as the plan has it: a pull request the user opened is
 * dated by when it last changed, and a reviewer's comment changes it too;
 * and a commit of theirs counts when someone else merges it. Where only
 * the user's own act may count, the pull request is dated by when they
 * opened it instead (see {@link PullRequestsBy}), and only the commits
 * they also committed count (see {@link CommitsBy}).
 *
 * The other times of last activity (the Repos table, health, the fleet)
 * say how busy a repository is, whoever made it so, and stay as they are.
 */

/** What the user last did in a project. */
export type ActivityKind = 'commit' | 'session' | 'mission' | 'pull-request';

export interface LastActivity {
  at: IsoDateTime;
  what: ActivityKind;
}

/**
 * How a Conductor team's work counts: by when its mission last made
 * progress and its agents' sessions last worked, or only by when the
 * mission was started. A team works on its own once started, so ending a
 * break early on what a team does would end it on work the user did not
 * do after the break began; starting one is the user's own act.
 */
export type MissionsBy = 'progress' | 'start';

/**
 * How a pull request the user opened counts: by when it last changed, or
 * only by when they opened it. A reviewer's comment, a review or a bot's
 * note changes it too, so a break that ends when the user works on the
 * project again must not end on that while they wait for a review.
 */
export type PullRequestsBy = 'updated' | 'opened';

/**
 * Which of the user's commits on GitHub count: every one they wrote, or
 * only those they also committed themselves. GitHub finds them by author,
 * so when someone else squash or rebase merges the user's pull request,
 * the commit that lands is the user's too, dated when it was merged; a
 * break that ends when the user works on the project again must not end
 * on that. GitHub commits itself what is merged or edited through it (its
 * website, `gh`, the API or auto-merge), so the user's own work there
 * counts only by author too. A clone's own commits ask for its identity as
 * committer already (see `git/read-clone.ts`), so either way they count.
 */
export type CommitsBy = 'author' | 'committer';

/** How the work of a team, a pull request and a commit counts; see {@link MissionsBy}. */
export interface ActivityOptions {
  missionsBy: MissionsBy;
  /** By when it last changed unless said. */
  pullRequestsBy?: PullRequestsBy;
  /** By author unless said. */
  commitsBy?: CommitsBy;
}

/** Where a session last worked, and when. */
export interface SessionFolder {
  id: string;
  cwd: string | null;
  lastAt: string | null;
}

export interface ActivityInput extends Placing {
  /**
   * The user's own commits, as many as are wanted: only the latest of each
   * project counts. `selfCommittedAt` is when the latest of them the user
   * also committed was made, which is all that counts by committer.
   */
  commits: readonly (Pick<Commit, 'repo' | 'at'> & { selfCommittedAt: string | null })[];
  /** The user's agent sessions, Conductor's among them: those are the ones with marks. */
  sessions: readonly SessionFolder[];
  /** Conductor's missions, which the user started. */
  missions: readonly Pick<Mission, 'repo' | 'startedAt' | 'endedAt' | 'lastProgressAt'>[];
  pullRequests: readonly Pick<PullRequest, 'repo' | 'createdAt' | 'updatedAt' | 'involvement'>[];
}

/**
 * Whether the commit a clone has checked out can only be the user's: the
 * clone has no remote at all, or the commit is not on any remote yet
 * (the branch is ahead of what it tracks, or is a branch of their own
 * that tracks nothing). Work on a branch of their own counts so, though
 * commits only reach the commits table once they are on the default
 * branch. A new branch with no commits of its own yet is dated by the
 * commit it started from: there is nothing more to know.
 */
function checkedOutIsOwn(
  clone: Pick<TrackedClone, 'repoId' | 'hasRemote' | 'ahead' | 'branch' | 'unpushedBranches'>,
): boolean {
  if (clone.repoId === null && !clone.hasRemote) return true;
  if ((clone.ahead ?? 0) > 0) return true;
  return clone.branch !== null && clone.unpushedBranches.includes(clone.branch);
}

/**
 * What the user last did in each project, by its id (`owner/name`, or
 * `local:<path>` for a clone with no GitHub repository):
 * - their commits: those on GitHub's default branches, all they wrote or
 *   only those they also committed by `commitsBy`, the latest one a
 *   clone's own identity wrote on any of its branches, and the commit a
 *   clone has checked out when no one else can have made it (see
 *   {@link checkedOutIsOwn});
 * - their agent sessions, placed by Conductor's marks where they have
 *   them, else by the folder they last worked in; with missions by
 *   start, only those with no marks, as a team's agents count then
 *   by when their mission was started;
 * - Conductor's missions, by `missionsBy`;
 * - the pull requests they opened, by when they last changed, or by
 *   when they were opened when asked to.
 * A project the user never worked on in any of these ways is not in it.
 * When two things happened at the same moment, the first of that list is
 * named.
 */
export function lastActivity(
  input: ActivityInput,
  { missionsBy, pullRequestsBy = 'updated', commitsBy = 'author' }: ActivityOptions,
): Map<string, LastActivity> {
  const latest = new Map<string, { ms: number; what: ActivityKind }>();
  const note = (repo: string | null, at: string | null, what: ActivityKind) => {
    if (repo === null || repo === '' || at === null) return;
    const ms = Date.parse(at);
    if (Number.isNaN(ms)) return;
    const known = latest.get(repo);
    if (known === undefined || ms > known.ms) latest.set(repo, { ms, what });
  };

  for (const commit of input.commits) {
    note(commit.repo, commitsBy === 'author' ? commit.at : commit.selfCommittedAt, 'commit');
  }
  for (const clone of input.clones) {
    const repo = cloneRepoId(clone);
    if (checkedOutIsOwn(clone)) note(repo, clone.lastCommitAt, 'commit');
    note(repo, clone.ownCommitAt, 'commit');
  }
  const placeOf = sessionPlacer(input);
  for (const { id, cwd, lastAt } of input.sessions) {
    if (missionsBy === 'start' && input.marks?.has(id) === true) continue;
    note(placeOf(id, cwd).repo, lastAt, 'session');
  }
  for (const mission of input.missions) {
    const at =
      missionsBy === 'start'
        ? mission.startedAt
        : (mission.lastProgressAt ?? mission.endedAt ?? mission.startedAt);
    note(mission.repo, at, 'mission');
  }
  for (const pr of input.pullRequests) {
    if (!pr.involvement.mine) continue;
    note(pr.repo, pullRequestsBy === 'opened' ? pr.createdAt : pr.updatedAt, 'pull-request');
  }

  return new Map(
    [...latest].map(([repo, { ms, what }]) => [repo, { at: new Date(ms).toISOString(), what }]),
  );
}

/**
 * A project's id in the form every spelling of it shares: a GitHub
 * repository's without case, a local clone's by its folder, compared as
 * clone paths are (either slash, no case on Windows).
 */
export function projectKey(id: string): string {
  return id.startsWith('local:')
    ? `local:${folderKey(id.slice('local:'.length))}`
    : id.toLowerCase();
}

/**
 * What the user last did in one project, however its id is spelled (in a
 * setting, say), or null when they never worked on it.
 */
export function activityOf(
  activity: ReadonlyMap<string, LastActivity>,
  id: string,
): LastActivity | null {
  const exact = activity.get(id);
  if (exact !== undefined) return exact;
  const key = projectKey(id);
  for (const [repo, last] of activity) {
    if (projectKey(repo) === key) return last;
  }
  return null;
}
