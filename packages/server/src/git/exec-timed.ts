import { execFile, type ExecFileException } from 'node:child_process';

/**
 * How long a program that was told to stop may keep what it prints open
 * before it is let go of. A program that ended can leave a program it
 * started holding its output, and on Windows the `git.exe` on the PATH is
 * often a small program that starts the real one.
 */
const LET_GO_MS = 2_000;

/** What `execFile` keeps of what a program prints when it is not told how much: 1 MiB. */
const EXEC_FILE_MAX_BUFFER = 1024 * 1024;

export interface TimedOptions {
  cwd?: string | undefined;
  /** How long the program may take before it is stopped. */
  timeoutMs: number;
  /** How much of what it prints may be kept. Without it, as much as `execFile` keeps. */
  maxBuffer?: number | undefined;
  /** The program's whole environment. Without it, the program has this process's own. */
  env?: Record<string, string> | undefined;
}

/** How a program ended, with everything it printed. */
export interface Finished {
  /** Null when the program ended with exit code 0. */
  error: ExecFileException | null;
  stdout: string;
  stderr: string;
  /** Whether it was stopped because it took too long. Then what it printed may be cut short. */
  tooSlow: boolean;
}

/** What is known about a program once it has ended, for {@link wasTooSlow}. */
export interface Ending {
  /** Whether it was sent the signal to stop, because its time ran out. */
  stopped: boolean;
  /** Whether what it printed had to be let go of before it was all read. */
  letGo: boolean;
  /** The signal that ended it, or null when it ended with an exit code of its own. */
  signal: string | null | undefined;
}

/**
 * Whether a program took too long. Being sent the signal to stop is not
 * enough: on a busy machine the time a program was given can run out while
 * the program's end waits, unseen, beside it, and the timer is seen first.
 * Such a program ended with an exit code of its own, and so it failed or
 * succeeded by itself. Only one that the signal ended, or whose output had
 * to be let go of, took too long.
 */
export function wasTooSlow({ stopped, letGo, signal }: Ending): boolean {
  return letGo || (stopped && signal != null);
}

/**
 * Runs a program without a shell, as `execFile` does, and stops it once it
 * has taken longer than `timeoutMs`. Not with `execFile`'s own `timeout`:
 * when that runs out, Node throws away what is left to read of what the
 * program printed, and reports the program as stopped, even when it had
 * ended by itself. So a program that failed at once looked slow, and one
 * that succeeded seemed to print nothing: for git, a clone with no changes
 * and no commits of the user's; for gh, no token. Here the program is only
 * sent the signal to stop, so one that had already ended keeps its own exit
 * code and all it printed. Resolves when the program fails or cannot be
 * found, too.
 */
export function execTimed(
  program: string,
  args: readonly string[],
  // Not left undefined: `execFile` would then keep all a program prints, however much.
  { timeoutMs, maxBuffer = EXEC_FILE_MAX_BUFFER, ...options }: TimedOptions,
): Promise<Finished> {
  return new Promise((resolve) => {
    let stopped = false;
    let letGo = false;
    const timers: NodeJS.Timeout[] = [];
    const child = execFile(
      program,
      args,
      { ...options, maxBuffer, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        for (const timer of timers) clearTimeout(timer);
        const tooSlow = wasTooSlow({ stopped, letGo, signal: error?.signal });
        resolve({ error, stdout, stderr, tooSlow });
      },
    );
    timers.push(
      setTimeout(() => {
        stopped = true;
        child.kill();
        timers.push(
          setTimeout(() => {
            letGo = true;
            child.stdout?.destroy();
            child.stderr?.destroy();
          }, LET_GO_MS),
        );
      }, timeoutMs),
    );
  });
}
