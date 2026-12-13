import path from 'node:path';
import type { LocalClone } from '@repo-pulse/shared';
import { BRANCH_ARGS, parseBranches, unpushedBranches } from './parse-branches.js';
import { parseStatus, STATUS_ARGS } from './parse-status.js';
import { gitHubRepoId, parseRemoteUrl } from './remote.js';
import { GitError, runGit } from './run.js';

/**
 * How far back the user's own commits on a clone's branches are looked
 * for, in days: as long as the cache keeps their commits from GitHub
 * (`WINDOWS.commitDays`), a week past the year a project is watched for.
 * It also bounds the walk, so a large repository is not read to its first
 * commit at every scan.
 */
export const OWN_COMMIT_DAYS = 372;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Reads the state of one clone with a handful of read-only git commands.
 * Rejects with a {@link GitError} when the folder cannot be read as a
 * repository, for example when git considers its ownership unsafe.
 * `knownOwnCommitAt` is what the last scan found for
 * {@link LocalClone.ownCommitAt}; it is kept when that one command fails
 * this time, so a slow scan does not make a project look quiet.
 */
export async function readClone(
  dir: string,
  now: Date = new Date(),
  knownOwnCommitAt: string | null = null,
): Promise<LocalClone> {
  const git = (args: readonly string[]) => runGit(args, { cwd: dir });
  const [statusText, branchText, stashText, remoteText, emailText] = await Promise.all([
    git(STATUS_ARGS),
    git(BRANCH_ARGS),
    git(['stash', 'list', '--format=%gd']),
    // Exits with 1 when there is no remote at all, which is an answer and not a failure.
    git(['config', '--get-regexp', '^remote\\..*\\.url$']).catch(emptyWhenFailed),
    // The identity the user commits with here, the clone's own or their global one. Exits with 1 when unset.
    git(['config', '--get', 'user.email']).catch(emptyWhenFailed),
  ]);

  const status = parseStatus(statusText);
  const remotes = parseRemotes(remoteText);
  const hasRemote = remotes.size > 0;
  // The repository's own remote is `origin`; any other remote stands in when there is none.
  const address = remotes.get('origin') ?? [...remotes.values()][0];
  const [lastCommit, ownCommit] =
    status.oid === null
      ? [null, null]
      : await Promise.all([
          lastCommitAt(git),
          ownCommitAt(git, emailText.trim(), status.branch === null, now),
        ]);

  return {
    path: dir,
    name: path.basename(dir),
    repoId: gitHubRepoId(address === undefined ? null : parseRemoteUrl(address)),
    hasRemote,
    branch: status.branch,
    upstream: status.upstream,
    ahead: status.ahead,
    behind: status.behind,
    changed: status.changed,
    staged: status.staged,
    conflicted: status.conflicted,
    untracked: status.untracked,
    stashes: lines(stashText).length,
    unpushedBranches: unpushedBranches(parseBranches(branchText), hasRemote),
    lastCommitAt: lastCommit,
    ownCommitAt: ownCommit === undefined ? knownOwnCommitAt : ownCommit,
    scannedAt: now.toISOString(),
  };
}

async function lastCommitAt(
  git: (args: readonly string[]) => Promise<string>,
): Promise<string | null> {
  const date = (await git(['log', '-1', '--format=%cI'])).trim();
  return date === '' ? null : new Date(date).toISOString();
}

/**
 * When the identity `email` last wrote and committed a commit on any
 * branch here or on a remote, by its author date. The commit a clone has
 * checked out moves with every pull, and the commits from GitHub are the
 * default branch's only, so a branch the user pushed and works on for
 * weeks would count nowhere else. Conductor's team branches (`conductor/<mission>/…`)
 * are left out: they live in the user's repository and their agents
 * commit as the user, but a team's work counts by its mission. `HEAD` is
 * added only when it is detached, since otherwise it is one of the
 * branches, and a team's branch checked out must stay left out. The stash
 * and tags are not branches and are left out too.
 *
 * The identity must have committed it too: when someone else squash
 * merges the user's pull request, on GitHub or anywhere, the commit is the
 * user's by author and can be dated when it was merged, and once fetched
 * it would end a break that waits for the user's own work. Git takes a
 * commit only when both `--author` and `--committer` match.
 *
 * Each is a pattern, so the address is matched as fixed text, whole
 * between its angle brackets and without regard to case, which is how
 * addresses are compared. Git walks and limits by commit date, and a
 * rebased or amended commit keeps its old author date, so every match is
 * listed and the latest author date is taken, within the window by author
 * date too. `--since` still bounds the walk.
 *
 * Resolves to undefined when the log fails or is too slow, which is not
 * knowing rather than knowing of none: it must not cost the rest of the
 * clone's state, nor what the last scan found.
 */
async function ownCommitAt(
  git: (args: readonly string[]) => Promise<string>,
  email: string,
  detached: boolean,
  now: Date,
): Promise<string | null | undefined> {
  if (email === '') return null;
  const since = now.getTime() - OWN_COMMIT_DAYS * DAY;
  let output: string;
  try {
    output = await git([
      'log',
      '--fixed-strings',
      '--regexp-ignore-case',
      `--author=<${email}>`,
      `--committer=<${email}>`,
      `--since=${new Date(since).toISOString()}`,
      '--format=%at',
      '--exclude=conductor/*',
      '--branches',
      '--exclude=*/conductor/*',
      '--remotes',
      ...(detached ? ['HEAD'] : []),
      // Ends the revisions, so a file named HEAD is never taken for one. Last, so that the address is
      // never the argument a message about a slow command names.
      '--',
    ]);
  } catch (error) {
    if (error instanceof GitError && error.failure !== 'not-installed') return undefined;
    throw error;
  }
  // A reduce, not a spread into Math.max: a busy year can list more commits than a call takes arguments.
  const latest = lines(output)
    .map((seconds) => Number(seconds) * 1000)
    .reduce((max, at) => (at >= since && at > max ? at : max), -Infinity);
  return latest === -Infinity ? null : new Date(latest).toISOString();
}

/** Reads `remote.<name>.url <address>` lines into a map from remote name to address. */
function parseRemotes(output: string): Map<string, string> {
  const remotes = new Map<string, string>();
  for (const line of lines(output)) {
    const match = /^remote\.(.+)\.url (.+)$/.exec(line);
    if (match?.[1] !== undefined && match[2] !== undefined) remotes.set(match[1], match[2]);
  }
  return remotes;
}

function lines(output: string): string[] {
  return output.split(/\r?\n/).filter((line) => line !== '');
}

function emptyWhenFailed(error: unknown): string {
  if (error instanceof GitError && error.failure === 'failed') return '';
  throw error;
}
