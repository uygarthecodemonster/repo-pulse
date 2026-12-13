import { parseArgs } from 'node:util';
import type { ConfigEnvironment } from '../config/paths.js';
import { loadNeedsList } from '../data/load-needs.js';
import { databaseFile, dataDir, openReadOnly } from '../db/open.js';
import { listClones } from '../git/clone-store.js';
import { paintFor } from './paint.js';
import {
  ciLines,
  failingCi,
  needsLines,
  repoName,
  summarise,
  summaryLines,
  unpushedClones,
  unpushedLines,
} from './views.js';

export const RP_USAGE = `rp: what needs you, from the terminal. It reads repo-pulse's cache and never asks GitHub.

Usage
  rp                 One line: what needs you, unpushed work, failing CI
  rp needs           Everything that needs you, most urgent first
  rp repos [--all]   Every repository where something is going on
  rp repo <name>     One repository
  rp unpushed        Work that exists only on this machine
  rp ci              Failing CI
  rp open [repo]     Open the dashboard, or one repository in it

Options
  --json             Print the data as JSON, on every form
  --if-needed        With rp alone: print nothing when nothing needs you`;

/** What `rp` touches outside itself. It is far less than the server's commands need, which keeps it fast. */
export interface RpIo {
  out: (line: string) => void;
  err: (line: string) => void;
  environment: Omit<ConfigEnvironment, 'readFile'>;
  now: () => Date;
  /** The user's time zone, for the times of day in what is printed. */
  timeZone: string;
  /** The width of the terminal. */
  width: number;
  /** Whether the output is a terminal that shows colour. */
  color: boolean;
  /** Opens a view of the dashboard in the browser, and returns the exit code. */
  open: (view: string) => Promise<number>;
}

/**
 * Runs one `rp` command and returns its exit code: 0 for done, 1 when the
 * cache cannot be read, 2 for a command that has to be typed differently.
 */
export async function runRp(argv: readonly string[], io: RpIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
        all: { type: 'boolean', default: false },
        'if-needed': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    io.err(error instanceof Error ? error.message : 'That could not be understood.');
    io.err('Run "rp help" to see the commands.');
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, name] = positionals;
  if (values.help || command === 'help') {
    io.out(RP_USAGE);
    return 0;
  }
  if (command === 'open' && name === undefined) return io.open('/');

  const cache = openReadOnly(databaseFile(dataDir(io.environment)));
  if (cache.db === undefined) {
    io.err(cache.problem);
    return 1;
  }
  const { db } = cache;
  try {
    const now = io.now();
    const view = { now, width: io.width, paint: paintFor(io.color && !values.json) };
    const print = (data: unknown, lines: () => string[]) => {
      for (const line of values.json ? [JSON.stringify(data, null, 2)] : lines()) io.out(line);
      return 0;
    };

    switch (command) {
      case undefined: {
        const summary = summarise(db, now, io.timeZone);
        const quiet = summary.needs + summary.unpushedRepos + summary.failingCiRepos === 0;
        if (values['if-needed'] && quiet) return 0;
        return print(summary, () => summaryLines(summary, now, view.paint));
      }
      case 'needs': {
        const { needs } = loadNeedsList(db, now, null, io.timeZone);
        return print(needs, () => needsLines(needs, view));
      }
      case 'ci': {
        const failing = failingCi(loadNeedsList(db, now, null, io.timeZone).needs);
        return print(failing, () => ciLines(failing, view));
      }
      case 'unpushed': {
        const clones = unpushedClones(listClones(db));
        return print(clones, () => unpushedLines(clones, view));
      }
      case 'repos':
      case 'repo':
      case 'open': {
        // Loaded only here: a table of repositories takes far more of the data layer than the summary does.
        const [{ loadRepoDetail, loadRepoRows }, repos] = await Promise.all([
          import('../data/repos.js'),
          import('./repo-view.js'),
        ]);
        const { findRepo, repoLines, reposLines, repoView } = repos;
        const rows = loadRepoRows(db, now, io.timeZone);
        if (command === 'repos') return print(rows, () => reposLines(rows, view, values.all));
        if (name === undefined) {
          io.err('Which repository? For example: rp repo harbor-web');
          return 2;
        }
        const match = findRepo(rows, name);
        if (match.row === undefined) {
          io.err(
            match.candidates.length === 0
              ? `No repository in the cache matches "${name}".`
              : `"${name}" could be: ${match.candidates.map((row) => repoName(row.id)).join(', ')}`,
          );
          return 2;
        }
        if (command === 'open') return await io.open(repoView(match.row.id));
        const detail = loadRepoDetail(db, match.row.id, now, io.timeZone, rows);
        if (detail === null) return 1;
        return print(detail, () => repoLines(detail, view));
      }
      default:
        io.err(`"${command}" is not an rp command.`);
        io.err('Run "rp help" to see the commands.');
        return 2;
    }
  } finally {
    db.close();
  }
}
