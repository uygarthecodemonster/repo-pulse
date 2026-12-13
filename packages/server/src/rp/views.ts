import type { DatabaseSync } from 'node:sqlite';
import type { NeedItem, TrackedClone, Urgency } from '@repo-pulse/shared';
import { loadNeedsList } from '../data/load-needs.js';
import { cloneRepoId } from '../data/needs.js';
import { LAST_SYNC_KEY, readSyncState } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import type { Paint } from './paint.js';
import { table, type Column } from './table.js';

export const MINUTE = 60_000;
/** Older than this, the summary says how old the data is. */
export const STALE_AFTER_MS = 15 * MINUTE;

/** The kinds of need that are a failing build. */
const CI_KINDS: readonly NeedItem['kind'][] = ['checks-failing', 'ci-failing'];

/** A short age for a table: "now", "5m", "3h", "2d", "6w". */
export function age(since: string | null, now: Date): string {
  if (since === null) return '';
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / MINUTE));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  const days = Math.floor(minutes / (24 * 60));
  return days < 14 ? `${days}d` : `${Math.floor(days / 7)}w`;
}

/** The name people use for a repository: `owner/name`, or the folder of a clone that has none. */
export function repoName(id: string): string {
  return id.startsWith('local:') ? (id.split(/[\\/]/).at(-1) ?? id) : id;
}

/** A clone with work that exists only on this machine. */
export interface UnpushedClone {
  repo: string;
  path: string;
  branch: string | null;
  /** Commits on the checked-out branch that are not on its upstream. */
  ahead: number;
  /** Branches that exist only here. */
  branches: readonly string[];
  /** Files changed or new, and not committed. */
  uncommitted: number;
  /** When repo-pulse first saw unpushed commits here. */
  since: string | null;
}

/** The clones with commits that are not on any remote, longest waiting first. */
export function unpushedClones(clones: readonly TrackedClone[]): UnpushedClone[] {
  return clones
    .filter((clone) => (clone.ahead ?? 0) > 0 || clone.unpushedBranches.length > 0)
    .map((clone) => ({
      repo: cloneRepoId(clone),
      path: clone.path,
      branch: clone.branch,
      ahead: clone.ahead ?? 0,
      branches: clone.unpushedBranches,
      uncommitted: clone.changed + clone.untracked,
      since: clone.unpushedSince,
    }))
    .sort((a, b) => (a.since ?? '').localeCompare(b.since ?? ''));
}

/** Everything `rp` alone says, as numbers. */
export interface Summary {
  /** How many things need the user, and how many of them now. */
  needs: number;
  now: number;
  /** Repositories with commits that are only on this machine. */
  unpushedRepos: number;
  /** Repositories where a build the user cares about is failing. */
  failingCiRepos: number;
  lastSyncAt: string | null;
}

export function summarise(db: DatabaseSync, now: Date, timeZone: string): Summary {
  const { needs } = loadNeedsList(db, now, null, timeZone);
  const lastSyncAt = readSyncState(db, LAST_SYNC_KEY);
  return {
    needs: needs.length,
    now: needs.filter((need) => need.urgency === 'now').length,
    unpushedRepos: new Set(unpushedClones(listClones(db)).map((clone) => clone.repo)).size,
    failingCiRepos: new Set(
      needs.filter((need) => CI_KINDS.includes(need.kind)).map((need) => need.repo),
    ).size,
    lastSyncAt: typeof lastSyncAt === 'string' ? lastSyncAt : null,
  };
}

/** The failing builds among what needs the user. */
export function failingCi(needs: readonly NeedItem[]): NeedItem[] {
  return needs.filter((need) => CI_KINDS.includes(need.kind));
}

/**
 * The summary in one line, such as "3 need you · 2 repos with unpushed work ·
 * CI failing in 1", and a second line only when the data is old.
 */
export function summaryLines(summary: Summary, now: Date, paint: Paint): string[] {
  const parts: string[] = [];
  if (summary.needs > 0) {
    const words = `${summary.needs} ${summary.needs === 1 ? 'needs' : 'need'} you`;
    parts.push(summary.now > 0 ? paint.bold(words) : words);
  }
  if (summary.unpushedRepos > 0) {
    parts.push(
      `${summary.unpushedRepos} ${summary.unpushedRepos === 1 ? 'repo' : 'repos'} with unpushed work`,
    );
  }
  if (summary.failingCiRepos > 0) parts.push(`CI failing in ${summary.failingCiRepos}`);

  const lines = [parts.length === 0 ? 'Nothing needs you.' : parts.join(' · ')];
  if (summary.lastSyncAt === null) {
    lines.push(paint.dim('Nothing has been fetched from GitHub yet. Check: repo-pulse status'));
  } else if (now.getTime() - Date.parse(summary.lastSyncAt) > STALE_AFTER_MS) {
    lines.push(
      paint.dim(
        `Last synced ${age(summary.lastSyncAt, now)} ago. Is repo-pulse running? Check: repo-pulse status`,
      ),
    );
  }
  return lines;
}

export const URGENCY_WORD: Record<Urgency, string> = { now: 'Now', soon: 'Soon', later: 'Later' };

export function urgencyPaint(paint: Paint, urgency: Urgency | null): (text: string) => string {
  // The word says it; the colour only repeats it. Red is kept for what has to be done now.
  return urgency === 'now' ? paint.red : urgency === 'soon' ? paint.yellow : paint.dim;
}

export interface ViewOptions {
  now: Date;
  width: number;
  paint: Paint;
}

/** `rp needs`: what needs the user, most urgent first, each with its next step. */
export function needsLines(
  needs: readonly NeedItem[],
  { now, width, paint }: ViewOptions,
  withRepo = true,
): string[] {
  if (needs.length === 0) return ['Nothing needs you.'];
  const columns: Column<NeedItem>[] = [
    {
      head: 'When',
      cell: (need) => URGENCY_WORD[need.urgency],
      paint: (text, need) => urgencyPaint(paint, need.urgency)(text),
    },
    // Left out where the repository is already said above the table.
    ...(withRepo
      ? [{ head: 'Repository', cell: (need: NeedItem) => repoName(need.repo), flexible: true }]
      : []),
    { head: 'What', cell: (need) => need.title, flexible: true },
    { head: 'For', cell: (need) => age(need.since, now), right: true },
    {
      head: 'Next step',
      cell: (need) => need.primary.label,
      paint: (text, need) =>
        need.primary.method === 'link' ? paint.link(text, need.primary.target) : text,
    },
  ];
  return table(needs, columns, { width, head: paint.dim });
}

/** `rp unpushed`: the work that exists only on this machine. */
export function unpushedLines(
  clones: readonly UnpushedClone[],
  { now, width, paint }: ViewOptions,
): string[] {
  if (clones.length === 0) return ['Everything committed here is pushed.'];
  const columns: Column<UnpushedClone>[] = [
    { head: 'Repository', cell: (clone) => repoName(clone.repo), flexible: true },
    { head: 'Branch', cell: (clone) => clone.branch ?? '(detached)', flexible: true },
    { head: 'Ahead', cell: (clone) => (clone.ahead > 0 ? String(clone.ahead) : ''), right: true },
    { head: 'Only here', cell: (clone) => clone.branches.join(', '), flexible: true },
    {
      head: 'Uncommitted',
      cell: (clone) => (clone.uncommitted > 0 ? String(clone.uncommitted) : ''),
      right: true,
    },
    { head: 'For', cell: (clone) => age(clone.since, now), right: true },
    { head: 'Folder', cell: (clone) => clone.path, flexible: true },
  ];
  return table(clones, columns, { width, head: paint.dim });
}

/** `rp ci`: the failing builds, each with the way to the failing job. */
export function ciLines(needs: readonly NeedItem[], { now, width, paint }: ViewOptions): string[] {
  if (needs.length === 0) return ['No failing CI.'];
  const columns: Column<NeedItem>[] = [
    { head: 'Repository', cell: (need) => repoName(need.repo), flexible: true },
    { head: 'What', cell: (need) => need.title, flexible: true },
    { head: 'Failing', cell: (need) => need.evidence, flexible: true },
    { head: 'For', cell: (need) => age(need.since, now), right: true },
    {
      head: 'Next step',
      cell: (need) => need.primary.label,
      paint: (text, need) =>
        need.primary.method === 'link' ? paint.link(text, need.primary.target) : text,
    },
  ];
  return table(needs, columns, { width, head: paint.dim });
}
