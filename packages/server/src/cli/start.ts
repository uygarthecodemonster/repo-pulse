import { ConfigError, loadConfig } from '../config/load.js';
import { dataDir } from '../db/open.js';
import type { Server } from '../server.js';
import type { Io } from './io.js';
import { probe } from './probe.js';
import { readVersion } from './version.js';

/** What went wrong, in a line that is safe to print: only the message, never an object with its fields. */
export function problemOf(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error.';
}

/** Says where the server is, then waits until it is told to stop, and stops it. */
export async function serveUntilStopped(io: Io, server: Server, lines: string[]): Promise<number> {
  for (const line of lines) io.out(line);
  io.out('Press Ctrl+C to stop.');
  await io.untilStopped();
  await server.close();
  io.out('repo-pulse has stopped.');
  return 0;
}

/**
 * `repo-pulse start`: runs the server and the sync until it is told to stop.
 * Starting a second time is not an error, so the login task and a terminal
 * can both ask for it.
 */
export async function start(io: Io): Promise<number> {
  let loaded;
  try {
    loaded = loadConfig(io.environment);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const { config, sources, file } = loaded;

  const running = await probe(io, config.port);
  if (running !== null) {
    io.out(`repo-pulse is already running at ${running.url}`);
    return 0;
  }

  const version = readVersion();
  let server: Server;
  try {
    server = await io.serve({
      config,
      loadedFrom: { sources, file },
      dataDir: dataDir(io.environment),
      version,
      session: io.session(),
      onError: (error) => {
        io.err(problemOf(error));
      },
    });
  } catch (error) {
    io.err(problemOf(error));
    return 1;
  }
  return serveUntilStopped(io, server, [`repo-pulse ${version} is running at ${server.url}`]);
}
