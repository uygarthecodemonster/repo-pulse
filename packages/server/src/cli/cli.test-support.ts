import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GitHubSession } from '../github/session.js';
import { startServer, type Server } from '../server.js';
import type { Io, RunResult } from './io.js';

export interface FakeIo extends Io {
  /** What was printed, line by line. */
  lines: string[];
  errors: string[];
  /** The programs that were started without waiting, as "file arg arg". */
  launched: string[];
  /** The programs that were run, as "file arg arg". */
  ran: string[];
  /** The files as the commands left them. They exist only here, so any system's paths work. */
  written: Map<string, string | Uint8Array>;
  /** The servers that were started, so a test can close what it left running. */
  servers: Server[];
  /** Ends `untilStopped`, as Ctrl+C would. */
  stop: () => void;
  /** A folder that is this test's own, for a data folder or a configuration file. */
  dir: string;
  remove: () => Promise<void>;
}

export interface FakeIoOptions {
  env?: Record<string, string>;
  platform?: NodeJS.Platform;
  now?: Date;
  /** Answers for programs that are run: the first whose key the command line contains. */
  programs?: Record<string, Partial<RunResult>>;
  /** Called as each program is run, to look at the machine at that moment. */
  onRun?: (line: string, io: FakeIo) => void;
}

/**
 * A machine for one test: its own empty folder, no GitHub token, a browser
 * that is only written down, and servers that keep nothing and take any
 * free port. The network is real but only ever reaches this machine.
 */
export function fakeIo({
  env = {},
  platform = process.platform,
  now = new Date('2026-03-02T10:00:00Z'),
  programs = {},
  onRun,
}: FakeIoOptions = {}): FakeIo {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-cli-'));
  let stop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const foreign = platform !== process.platform;
  const io: FakeIo = {
    lines: [],
    errors: [],
    launched: [],
    ran: [],
    written: new Map(),
    servers: [],
    dir,
    stop,
    out: (line) => io.lines.push(line),
    err: (line) => io.errors.push(line),
    environment: {
      // Another system's paths cannot point into this one's folders, so there the machine is an empty one.
      env: foreign
        ? env
        : {
            REPO_PULSE_CONFIG: path.join(dir, 'config.toml'),
            REPO_PULSE_DATA_DIR: path.join(dir, 'data'),
            ...env,
          },
      platform,
      homeDir: !foreign ? dir : platform === 'win32' ? 'C:\\Users\\sam' : '/home/sam',
      readFile(file) {
        // What a command wrote is what the next one reads.
        const written = io.written.get(file);
        if (written !== undefined) return Buffer.from(written).toString('utf8');
        try {
          return readFileSync(file, 'utf8');
        } catch {
          return null;
        }
      },
    },
    programs: foreign
      ? platform === 'win32'
        ? {
            node: 'C:\\Program Files\\nodejs\\node.exe',
            repoPulse: 'C:\\Tools\\repo-pulse\\dist\\bin\\repo-pulse.js',
            rp: 'C:\\Tools\\repo-pulse\\dist\\bin\\rp.js',
            hook: 'C:\\Tools\\repo-pulse\\dist\\bin\\hook.js',
          }
        : {
            node: '/usr/local/bin/node',
            repoPulse: '/opt/repo-pulse/dist/bin/repo-pulse.js',
            rp: '/opt/repo-pulse/dist/bin/rp.js',
            hook: '/opt/repo-pulse/dist/bin/hook.js',
          }
      : {
          node: process.execPath,
          repoPulse: path.join(dir, 'bin', 'repo-pulse.js'),
          rp: path.join(dir, 'bin', 'rp.js'),
          hook: path.join(dir, 'bin', 'hook.js'),
        },
    files: {
      write: (file, content) => io.written.set(file, content),
      remove: (file) => io.written.delete(file),
      exists: (file) => io.written.has(file),
    },
    now: () => now,
    fetch: (input, init) => fetch(input, init),
    run: (file, args) => {
      const line = [file, ...args].join(' ');
      io.ran.push(line);
      onRun?.(line, io);
      const answer = Object.entries(programs).find(([key]) => line.includes(key))?.[1];
      return Promise.resolve({ code: 0, stdout: '', stderr: '', ...answer });
    },
    launch: (file, args) => {
      io.launched.push([file, ...args].join(' '));
    },
    session: () => new GitHubSession(() => Promise.resolve(null)),
    serve: async (options) => {
      const server = await startServer({ ...options, dataDir: ':memory:', webDir: null });
      io.servers.push(server);
      return server;
    },
    untilStopped: () => stopped,
    remove: async () => {
      await Promise.allSettled(io.servers.map((server) => server.close()));
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return io;
}

/** A port nothing listens on: one the system just gave out and took back. */
export async function freePort(): Promise<number> {
  const { createServer } = await import('node:net');
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** Whether something could listen on `port` just now. */
async function canListen(port: number): Promise<boolean> {
  const { createServer } = await import('node:net');
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => {
      resolve(false);
    });
    server.listen(port, '127.0.0.1', () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

/**
 * A port that is free together with the one after it, for the demo, which
 * runs on the next port. It is picked below the ports the system gives out
 * on its own (from 32768 on Linux, 49152 on Windows): Windows gives those
 * out in order, so the port after one it just gave out would go to the
 * next test of another file that asks for any port.
 */
export async function freePortPair(): Promise<number> {
  for (let tries = 0; tries < 100; tries += 1) {
    const port = 20_000 + Math.floor(Math.random() * 12_000);
    if ((await canListen(port)) && (await canListen(port + 1))) return port;
  }
  throw new Error('No two free ports in a row.');
}

/** Waits until something a test started in the background has happened. */
export async function until(check: () => boolean, what: string): Promise<void> {
  for (let tries = 0; tries < 400; tries++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${what}`);
}
