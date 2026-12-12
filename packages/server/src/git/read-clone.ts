import path from 'node:path';
import type { LocalClone } from '@repo-pulse/shared';
import { BRANCH_ARGS, parseBranches, unpushedBranches } from './parse-branches.js';
import { parseStatus, STATUS_ARGS } from './parse-status.js';
import { gitHubRepoId, parseRemoteUrl } from './remote.js';
import { GitError, runGit } from './run.js';

/**
 * Reads the state of one clone with a handful of read-only git commands.
 * Rejects with a {@link GitError} when the folder cannot be read as a
 * repository, for example when git considers its ownership unsafe.
 */
export async function readClone(dir: string, now: Date = new Date()): Promise<LocalClone> {
  const git = (args: readonly string[]) => runGit(args, { cwd: dir });
  const [statusText, branchText, stashText, remoteText] = await Promise.all([
    git(STATUS_ARGS),
    git(BRANCH_ARGS),
    git(['stash', 'list', '--format=%gd']),
    // Exits with 1 when there is no remote at all, which is an answer and not a failure.
    git(['config', '--get-regexp', '^remote\\..*\\.url$']).catch(emptyWhenFailed),
  ]);

  const status = parseStatus(statusText);
  const remotes = parseRemotes(remoteText);
  const hasRemote = remotes.size > 0;
  // The repository's own remote is `origin`; any other remote stands in when there is none.
  const address = remotes.get('origin') ?? [...remotes.values()][0];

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
    lastCommitAt: status.oid === null ? null : await lastCommitAt(git),
    scannedAt: now.toISOString(),
  };
}

async function lastCommitAt(
  git: (args: readonly string[]) => Promise<string>,
): Promise<string | null> {
  const date = (await git(['log', '-1', '--format=%cI'])).trim();
  return date === '' ? null : new Date(date).toISOString();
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
