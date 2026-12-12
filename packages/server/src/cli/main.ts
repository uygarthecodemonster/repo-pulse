import { parseArgs } from 'node:util';
import type { Io } from './io.js';
import { open } from './open.js';
import { problemOf, start } from './start.js';
import { status } from './status.js';
import { readVersion } from './version.js';

export const USAGE = `repo-pulse: one dashboard for every repository you work on

Usage
  repo-pulse start             Run the server and the sync, until Ctrl+C
  repo-pulse status [--json]   Is it running, when did it last sync, how much of GitHub's limit is left
  repo-pulse open [view]       Open the dashboard in the browser, for example: repo-pulse open /repos
  repo-pulse help              Show this
  repo-pulse --version         Show the version`;

/**
 * Runs one `repo-pulse` command and returns its exit code: 0 for done, 1 for
 * "could not" or "not running", 2 for a command or a configuration that has
 * to be fixed first.
 */
export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (error) {
    io.err(problemOf(error));
    io.err('Run "repo-pulse help" to see the commands.');
    return 2;
  }
  const { values, positionals } = parsed;
  const [command = 'help', ...rest] = positionals;

  if (values.version) {
    io.out(readVersion());
    return 0;
  }
  if (values.help || command === 'help') {
    io.out(USAGE);
    return 0;
  }

  try {
    switch (command) {
      case 'start':
        return await start(io);
      case 'status':
        return await status(io, { json: values.json });
      case 'open':
        return await open(io, rest[0]);
      default:
        io.err(`"${command}" is not a repo-pulse command.`);
        io.err('Run "repo-pulse help" to see the commands.');
        return 2;
    }
  } catch (error) {
    io.err(problemOf(error));
    return 1;
  }
}
