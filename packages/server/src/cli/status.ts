import { ConfigError, loadConfig } from '../config/load.js';
import type { Io } from './io.js';
import { localUrl, probe } from './probe.js';
import { budgetWords, syncWords, tightestBudget } from './words.js';

/**
 * `repo-pulse status`: whether it is running, when it last synced, and how
 * much of GitHub's allowance is left. Exits with 1 when it is not running,
 * so a script can test for it.
 */
export async function status(io: Io, options: { json: boolean }): Promise<number> {
  let config;
  try {
    ({ config } = loadConfig(io.environment));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const running = await probe(io, config.port);
  const url = localUrl(config.port);

  if (options.json) {
    io.out(
      JSON.stringify(
        running === null
          ? { running: false, url }
          : {
              running: true,
              url,
              version: running.meta.version,
              state: running.status?.state ?? null,
              lastSyncAt: running.status?.lastSyncAt ?? running.meta.lastSyncAt,
              problem: running.status?.problem ?? null,
              budget: tightestBudget(running.status?.budgets ?? []),
            },
        null,
        2,
      ),
    );
    return running === null ? 1 : 0;
  }

  if (running === null) {
    io.out(`repo-pulse is not running on ${url}`);
    io.out('Start it with: repo-pulse start');
    return 1;
  }
  io.out(`repo-pulse ${running.meta.version} is running at ${running.url}`);
  if (running.status === null) {
    io.out('  Sync     could not be read just now');
    return 0;
  }
  io.out(`  Sync     ${syncWords(running.status, io.now())}`);
  if (running.status.problem !== null) io.out(`  Problem  ${running.status.problem}`);
  io.out(`  GitHub   ${budgetWords(running.status.budgets)}`);
  return 0;
}
