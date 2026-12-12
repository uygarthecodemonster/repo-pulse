import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { Io } from '../cli/io.js';
import { localUrl } from '../cli/probe.js';
import { readVersion } from '../cli/version.js';
import { loadConfig } from '../config/load.js';
import { systemTimeZone } from '../data/calendar.js';
import { databaseFile, dataDir, openReadOnly } from '../db/open.js';
import { createMcpServer } from './tools.js';

/** Resolves when the program that started the server closes its end. */
function inputEnded(): Promise<void> {
  return new Promise((resolve) => {
    process.stdin.once('end', resolve);
    process.stdin.once('close', resolve);
  });
}

/**
 * `repo-pulse mcp`: serves the tools to an agent over standard input and
 * output, until the agent closes the connection.
 *
 * It reads the cache and nothing else: it does not start the sync, does
 * not look for a GitHub token and opens no port. The cache is opened for
 * each call and for reading only, so the server can keep writing to it.
 * Nothing is printed, because standard output belongs to the protocol.
 */
export async function mcp(
  io: Io,
  transport: Transport = new StdioServerTransport(),
  ended: Promise<void> = inputEnded(),
): Promise<number> {
  const { config } = loadConfig(io.environment);
  const file = databaseFile(dataDir(io.environment));
  const server = createMcpServer({
    open: () => {
      const cache = openReadOnly(file);
      if (cache.problem !== undefined) return { problem: cache.problem };
      const { db } = cache;
      return {
        db,
        close: () => {
          db.close();
        },
      };
    },
    now: io.now,
    timeZone: systemTimeZone(),
    dashboard: localUrl(config.port),
    version: readVersion(),
  });
  const closed = new Promise<void>((resolve) => {
    server.server.onclose = resolve;
  });
  await server.connect(transport);
  await Promise.race([closed, ended, io.untilStopped()]);
  await server.close();
  return 0;
}
