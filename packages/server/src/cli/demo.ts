import { ConfigError, loadConfig } from '../config/load.js';
import type { Server } from '../server.js';
import type { Io } from './io.js';
import { openUrl } from './open.js';
import { problemOf, serveUntilStopped } from './start.js';
import { readVersion } from './version.js';

export interface DemoOptions {
  /** The port to serve the demo on. By default the one after the configured port. */
  port: number | undefined;
  /** Open the browser on it. */
  open: boolean;
}

/**
 * `repo-pulse demo`: the whole interface with invented data. It reads no
 * repository, asks GitHub nothing, and keeps nothing when it stops. It runs
 * beside the real one, on the next port.
 */
export async function demo(io: Io, options: DemoOptions): Promise<number> {
  let config;
  try {
    ({ config } = loadConfig(io.environment));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const port = options.port ?? config.port + 1;
  const version = readVersion();
  let server: Server;
  try {
    server = await io.serve({
      config,
      dataDir: ':memory:',
      version,
      port,
      demo: true,
      onError: (error) => {
        io.err(problemOf(error));
      },
    });
  } catch (error) {
    io.err(problemOf(error));
    return 1;
  }
  if (options.open) openUrl(io, server.url);
  return serveUntilStopped(io, server, [
    `The repo-pulse demo is running at ${server.url}`,
    'Everything in it is invented. Nothing is read from your repositories or from GitHub.',
  ]);
}
