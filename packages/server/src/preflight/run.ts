import { execFile } from 'node:child_process';
import { childEnvironment } from '../git/environment.js';
import { parseReport, type ParsedReport } from './report.js';

/** What came of running a program: how it ended and what it printed, or why it did not run. */
export type Ran = { code: number; stdout: string } | 'missing' | 'timeout';

export type Exec = (
  program: string,
  args: readonly string[],
  options: { cwd?: string; timeoutMs: number },
) => Promise<Ran>;

/** The program to run when the configuration names none: whatever `preflight` is on the PATH. */
export const DEFAULT_PROGRAM = 'preflight';

/** A check of a large change takes a few seconds. One that takes this long is given up. */
export const CHECK_TIMEOUT_MS = 60_000;
const VERSION_TIMEOUT_MS = 10_000;

/**
 * Runs a program without a shell and never rejects. Nothing it prints to
 * standard error is kept: only what it printed as its result.
 */
export const execProgram: Exec = (program, args, { cwd, timeoutMs }) =>
  new Promise((resolve) => {
    execFile(
      program,
      [...args],
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
        // Without repo-pulse's tokens, as for git: preflight reads a clone and needs none.
        env: childEnvironment({
          // preflight runs git: it must not rewrite the index or wait for a password either.
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
          NO_COLOR: '1',
        }),
      },
      (error, stdout) => {
        if (error === null) resolve({ code: 0, stdout });
        else if ((error as NodeJS.ErrnoException).code === 'ENOENT') resolve('missing');
        else if (error.killed === true) resolve('timeout');
        else resolve({ code: typeof error.code === 'number' ? error.code : -1, stdout });
      },
    );
  });

export type Detected = { state: 'ready'; version: string | null } | { state: 'not-installed' };

/** Looks for preflight by asking it for its version. */
export async function detect(exec: Exec, program: string): Promise<Detected> {
  const ran = await exec(program, ['--version'], { timeoutMs: VERSION_TIMEOUT_MS });
  if (typeof ran === 'string' || ran.code !== 0) return { state: 'not-installed' };
  // It prints "git-preflight 0.3.0".
  const version = /\d+\.\d+[\w.+-]*/.exec(ran.stdout)?.[0] ?? null;
  return { state: 'ready', version };
}

/**
 * Checks the uncommitted changes of one clone: staged and unstaged
 * together. preflight ends with 0 when the change passes and 1 when
 * something in it would block a commit, and prints its report either way;
 * anything else means it could not run there.
 */
export async function checkClone(
  exec: Exec,
  program: string,
  folder: string,
): Promise<ParsedReport> {
  const ran = await exec(program, ['check', '--all', '--format', 'json'], {
    cwd: folder,
    timeoutMs: CHECK_TIMEOUT_MS,
  });
  if (ran === 'missing') return { problem: 'preflight is not installed.' };
  if (ran === 'timeout') return { problem: 'preflight took too long.' };
  if (ran.code !== 0 && ran.code !== 1)
    return { problem: 'preflight could not check this folder.' };
  return parseReport(ran.stdout);
}
