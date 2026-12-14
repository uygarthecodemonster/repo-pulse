import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemEnvironment } from '../config/load.js';
import type { ConfigEnvironment } from '../config/paths.js';
import { execTimed } from '../git/exec-timed.js';
import { GitHubSession } from '../github/session.js';
import { resolveToken } from '../github/token.js';
import { startServer, type Server, type ServerOptions } from '../server.js';

export interface RunResult {
  /** The program's exit code, or -1 when it could not be started or took too long. */
  code: number;
  stdout: string;
  stderr: string;
}

/** The files that start repo-pulse: Node itself, the two commands, and what an agent's hook runs. All absolute paths. */
export interface Programs {
  node: string;
  repoPulse: string;
  rp: string;
  hook: string;
}

/** The few things a command does to files. Reading goes through the environment. */
export interface Files {
  /** Writes a file, and creates its folder when that is missing. */
  write: (file: string, content: string | Uint8Array) => void;
  /** Removes a file. One that is not there is not an error. */
  remove: (file: string) => void;
  exists: (file: string) => boolean;
}

/**
 * Everything a command touches outside itself: the terminal, the machine's
 * settings, the clock, the network and other programs. A test stands in for
 * all of it, so no test starts a browser or reads the real account.
 */
export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
  environment: ConfigEnvironment;
  /** Where this installation's own programs are, for what has to start them later. */
  programs: Programs;
  files: Files;
  now: () => Date;
  fetch: typeof fetch;
  /** Runs a program and waits for it. Never through a shell, so no argument is ever interpreted. */
  run: (file: string, args: readonly string[]) => Promise<RunResult>;
  /** Starts a program and does not wait for it, as for a browser. */
  launch: (file: string, args: readonly string[]) => void;
  /** Where the GitHub token comes from, for the server a command starts. */
  session: () => GitHubSession;
  /** Starts the server. A test starts one that keeps nothing and takes any free port. */
  serve: (options: ServerOptions) => Promise<Server>;
  /** Resolves when the user or the system asks the program to stop. */
  untilStopped: () => Promise<void>;
}

function run(file: string, args: readonly string[]): Promise<RunResult> {
  return runFor(file, args, 30_000);
}

/**
 * Runs a program and waits for it, for at most `timeoutMs`. One that took
 * too long ends with code -1, as one that could not be started does, and
 * what it printed may be cut short. It has this process's own environment:
 * the programs it runs, such as schtasks and the credential store's, need
 * the user's. Tests run another program with a shorter time.
 */
export async function runFor(
  file: string,
  args: readonly string[],
  timeoutMs: number,
): Promise<RunResult> {
  const { error, stdout, stderr, tooSlow } = await execTimed(file, args, { timeoutMs });
  // First: what a program that took too long printed may be cut short, even when it ended well.
  if (tooSlow) return { code: -1, stdout, stderr };
  const code = error === null ? 0 : typeof error.code === 'number' ? error.code : -1;
  return { code, stdout, stderr };
}

function launch(file: string, args: readonly string[]): void {
  const child = spawn(file, [...args], { detached: true, stdio: 'ignore', windowsHide: true });
  // A browser that cannot be started is reported by the command that asked for it, not by a crash.
  child.on('error', () => undefined);
  child.unref();
}

function untilStopped(): Promise<void> {
  return new Promise((resolve) => {
    const stop = () => {
      resolve();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    // Windows sends this when the console window is closed or the user logs off.
    process.once('SIGBREAK', stop);
  });
}

/** The real machine. */
export function systemIo(): Io {
  return {
    out: (line) => {
      process.stdout.write(`${line}\n`);
    },
    err: (line) => {
      process.stderr.write(`${line}\n`);
    },
    environment: systemEnvironment(),
    programs: {
      node: process.execPath,
      repoPulse: fileURLToPath(new URL('../bin/repo-pulse.js', import.meta.url)),
      rp: fileURLToPath(new URL('../bin/rp.js', import.meta.url)),
      hook: fileURLToPath(new URL('../bin/hook.js', import.meta.url)),
    },
    files: {
      write: (file, content) => {
        mkdirSync(path.dirname(file), { recursive: true });
        // Written beside the file and then moved over it, so that a file is never left half written.
        const draft = `${file}.repo-pulse-${String(process.pid)}.tmp`;
        writeFileSync(draft, content);
        renameSync(draft, file);
      },
      remove: (file) => {
        rmSync(file, { force: true });
      },
      exists: existsSync,
    },
    now: () => new Date(),
    fetch: (input, init) => fetch(input, init),
    run,
    launch,
    session: () => new GitHubSession(() => resolveToken({ env: process.env })),
    serve: startServer,
    untilStopped,
  };
}
