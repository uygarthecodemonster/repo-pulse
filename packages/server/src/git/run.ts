import { childEnvironment } from './environment.js';
import { execTimed } from './exec-timed.js';

export type GitFailure = 'not-installed' | 'timeout' | 'failed';

/** A git command that did not produce a result. `stderr` is git's own words and is never shown raw. */
export class GitError extends Error {
  override name = 'GitError';
  constructor(
    readonly failure: GitFailure,
    message: string,
    readonly stderr = '',
  ) {
    super(message);
  }
}

export interface RunOptions {
  cwd: string;
  /** How long the command may take before it is stopped. */
  timeoutMs?: number;
  /** The program to run. Tests replace it; everything else leaves it as `git`. */
  program?: string;
}

/**
 * The only git commands repo-pulse ever runs. Each one reads and none of them
 * writes, so "never modify a repository" is a property of this list and not
 * of the care taken by every caller.
 */
const READ_ONLY: Readonly<Record<string, (args: readonly string[]) => boolean>> = {
  status: () => true,
  log: () => true,
  'rev-parse': () => true,
  'rev-list': () => true,
  'for-each-ref': () => true,
  'ls-files': () => true,
  // These have forms that write, so only the reading form is allowed.
  stash: (args) => args[0] === 'list',
  config: (args) => args[0] === '--get' || args[0] === '--get-regexp',
  worktree: (args) => args[0] === 'list',
  remote: (args) => args.length === 0 || args[0] === '-v' || args[0] === 'get-url',
};

/**
 * Settings for every command:
 * - `--no-optional-locks` stops `git status` from rewriting the index to
 *   refresh it, which would touch the repository and race with the user.
 * - `core.fsmonitor=false` stops git from running a program that the
 *   repository's own config names, which matters for a clone of someone
 *   else's repository.
 */
const ALWAYS = ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false'];

/** Whether repo-pulse may run this git command. */
export function isReadOnly(args: readonly string[]): boolean {
  const [command, ...rest] = args;
  if (command === undefined || !Object.hasOwn(READ_ONLY, command)) return false;
  // `git log --output=file` writes a file, so no command may be given that option.
  if (rest.some((arg) => arg.startsWith('--output'))) return false;
  return READ_ONLY[command]?.(rest) ?? false;
}

/** Runs a read-only git command in a folder and returns what it printed. */
export function runGit(args: readonly string[], options: RunOptions): Promise<string> {
  if (!isReadOnly(args)) {
    return Promise.reject(
      new GitError(
        'failed',
        `Refusing to run "git ${args.join(' ')}": it is not a read-only command.`,
      ),
    );
  }
  return run([...ALWAYS, ...args], options);
}

async function run(
  args: readonly string[],
  { cwd, timeoutMs = 10_000, program = 'git' }: RunOptions,
): Promise<string> {
  const { error, stdout, stderr, tooSlow } = await execTimed(program, args, {
    cwd,
    timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
    // Without repo-pulse's tokens: a clone's hooks and config may name a program to run.
    env: childEnvironment({
      GIT_OPTIONAL_LOCKS: '0',
      // Never wait for a password or a passphrase: there is nobody to type one.
      GIT_TERMINAL_PROMPT: '0',
      // Messages in one language, so the few that are read can be recognised.
      LC_ALL: 'C',
    }),
  });
  // First: what a program that took too long printed may be cut short, even when it ended well.
  if (tooSlow) {
    throw new GitError('timeout', `git ${args.at(-1) ?? ''} took longer than ${timeoutMs}ms.`);
  }
  if (error === null) return stdout;
  if (error.code === 'ENOENT') {
    throw new GitError('not-installed', `Could not run "${program}". Is git installed?`);
  }
  throw new GitError('failed', `git exited with code ${error.code ?? 'unknown'}.`, stderr);
}

/** For tests only: runs any program through the same path, without the read-only check. */
export const runUnchecked = run;
