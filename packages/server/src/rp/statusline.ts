import type { DatabaseSync } from 'node:sqlite';
import type { RepoRow } from '@repo-pulse/shared';
import type { ConfigEnvironment } from '../config/paths.js';
import { cloneOfFolder } from '../data/agent-sessions.js';
import { loadNeedsList } from '../data/load-needs.js';
import { cloneRepoId } from '../data/needs.js';
import { databaseFile, dataDir, openReadOnly } from '../db/open.js';
import { LAST_SYNC_KEY, readSyncState } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { paintFor, plain, type Paint } from './paint.js';
import { age, repoName, STALE_AFTER_MS, urgencyPaint } from './views.js';

export interface StatuslineIo {
  out: (line: string) => void;
  environment: ConfigEnvironment;
  now: () => Date;
  /** What Claude Code wrote to the command, or null when nothing came. */
  input: () => Promise<string | null>;
  /** The folder the command was started in, for when Claude Code names none. */
  cwd: string;
  color: boolean;
  timeZone: string;
}

/** The folder Claude Code is working in, from what it hands a status line. */
export function folderOf(input: string | null, fallback: string): string {
  if (input === null) return fallback;
  try {
    const data = JSON.parse(input) as { workspace?: { current_dir?: unknown }; cwd?: unknown };
    const folder = data.workspace?.current_dir ?? data.cwd;
    return typeof folder === 'string' && folder !== '' ? folder : fallback;
  } catch {
    return fallback;
  }
}

const count = (items: readonly { urgency: 'now' | 'soon' | 'later' }[]) =>
  items.some((item) => item.urgency === 'now')
    ? 'now'
    : items.some((item) => item.urgency === 'soon')
      ? 'soon'
      : items.length > 0
        ? 'later'
        : null;

const needWords = (items: number) => `${String(items)} ${items === 1 ? 'needs' : 'need'} you`;

/** The branch and how far it is from its upstream: `main ↑2 ↓1`. */
function branchWords(local: NonNullable<RepoRow['local']>): string {
  const parts = [local.branch ?? 'detached'];
  if ((local.ahead ?? 0) > 0) parts.push(`↑${String(local.ahead)}`);
  if ((local.behind ?? 0) > 0) parts.push(`↓${String(local.behind)}`);
  const uncommitted = local.changed + local.untracked;
  if (uncommitted > 0) parts.push(`${String(uncommitted)} uncommitted`);
  return parts.join(' ');
}

async function line(db: DatabaseSync, io: StatuslineIo, paint: Paint): Promise<string> {
  const now = io.now();
  const folder = folderOf(await io.input(), io.cwd);
  const clone = cloneOfFolder(listClones(db), folder);
  const { needs } = loadNeedsList(db, now, null, io.timeZone);
  const parts: string[] = [];

  let here = needs;
  if (clone !== null) {
    const id = cloneRepoId(clone);
    here = needs.filter((need) => need.repo === id);
    // The health takes every repository's row, so it is loaded only when there is a repository to show.
    const { loadRepoRows } = await import('../data/repos.js');
    const row = loadRepoRows(db, now, io.timeZone).find((entry) => entry.id === id);
    parts.push(paint.bold(plain(repoName(id))));
    if (row !== undefined) {
      parts.push(`health ${String(row.health.score)}`);
      if (row.local !== null) parts.push(plain(branchWords(row.local)));
      if (row.ci.state !== 'none') {
        const words = `CI ${row.ci.state}`;
        parts.push(row.ci.state === 'failing' ? paint.yellow(words) : words);
      }
    }
  } else {
    parts.push(paint.bold('repo-pulse'));
  }

  const elsewhere = needs.length - here.length;
  if (needs.length === 0) {
    parts.push('nothing needs you');
  } else if (clone === null) {
    parts.push(urgencyPaint(paint, count(needs))(needWords(needs.length)));
  } else {
    const words = here.length === 0 ? 'nothing needs you here' : `${needWords(here.length)} here`;
    parts.push(
      urgencyPaint(paint, count(here))(words) +
        (elsewhere > 0 ? paint.dim(`, ${String(elsewhere)} elsewhere`) : ''),
    );
  }

  const lastSyncAt = readSyncState(db, LAST_SYNC_KEY);
  if (typeof lastSyncAt === 'string' && now.getTime() - Date.parse(lastSyncAt) > STALE_AFTER_MS) {
    parts.push(paint.dim(`synced ${age(lastSyncAt, now)} ago`));
  }
  return parts.join(paint.dim(' · '));
}

/**
 * `repo-pulse statusline`: one line for Claude Code's status line, about
 * the repository the session works in: its health, its branch and how far
 * that is from its upstream, the state of CI, and how much needs the user.
 *
 * It reads the cache and nothing else, and always ends with success: a
 * status line that fails would only show an error where the line belongs.
 */
export async function runStatusline(io: StatuslineIo): Promise<number> {
  const paint = paintFor(io.color);
  try {
    const cache = openReadOnly(databaseFile(dataDir(io.environment)));
    if (cache.db === undefined) {
      io.out(paint.dim('repo-pulse has not run yet'));
      return 0;
    }
    try {
      io.out(await line(cache.db, io, paint));
    } finally {
      cache.db.close();
    }
  } catch {
    io.out(paint.dim('repo-pulse could not read its cache'));
  }
  return 0;
}
