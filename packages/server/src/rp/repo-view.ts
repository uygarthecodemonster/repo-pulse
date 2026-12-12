import type { RepoDetail, RepoRow } from '@repo-pulse/shared';
import { table, type Column } from './table.js';
import {
  age,
  MINUTE,
  needsLines,
  repoName,
  URGENCY_WORD,
  urgencyPaint,
  type ViewOptions,
} from './views.js';

/** The repository a name points at, or the ones it could mean when it is not clear. */
export type RepoMatch =
  { row: RepoRow; candidates?: never } | { row?: never; candidates: RepoRow[] };

/**
 * Finds a repository by what people type: its `owner/name`, its name alone,
 * or a part of either when only one repository has it. Case does not matter.
 */
export function findRepo(rows: readonly RepoRow[], text: string): RepoMatch {
  const wanted = text.trim().toLowerCase();
  const exact = rows.filter((row) => row.id.toLowerCase() === wanted);
  const byName = rows.filter((row) => row.name.toLowerCase() === wanted);
  const partial = rows.filter((row) => repoName(row.id).toLowerCase().includes(wanted));
  for (const found of [exact, byName, partial]) {
    const [row] = found;
    if (found.length === 1 && row !== undefined) return { row };
    if (found.length > 1) return { candidates: found };
  }
  return { candidates: [] };
}

/** Where a repository's page is in the dashboard. */
export function repoView(id: string): string {
  return `/repos/${id.split('/').map(encodeURIComponent).join('/')}`;
}

/** `rp repo <name>`: one repository: what needs the user there, its clones, its CI. */
export function repoLines(detail: RepoDetail, options: ViewOptions): string[] {
  const { now, paint } = options;
  const { row } = detail;
  const facts = [
    `health ${row.health.score}`,
    row.relation === 'local' ? 'only on this machine' : row.isPrivate ? 'private' : 'public',
    ...(row.language === null ? [] : [row.language]),
  ];
  const lines = [`${paint.bold(repoName(row.id))}  ${paint.dim(facts.join(' · '))}`];
  if (row.url !== null) lines.push(paint.dim(row.url));
  if (row.health.score < 100) {
    lines.push(paint.dim(row.health.reasons.map((reason) => reason.text).join(' · ')));
  }

  lines.push('', paint.bold('Needs you'));
  lines.push(...needsLines(detail.needs, options, false).map((line) => `  ${line}`));

  if (detail.clones.length > 0) {
    lines.push('', paint.bold('On this machine'));
    for (const clone of detail.clones) {
      const state: string[] = [];
      const uncommitted = clone.changed + clone.untracked;
      if (uncommitted > 0) state.push(`${uncommitted} uncommitted`);
      if ((clone.ahead ?? 0) > 0) state.push(`${clone.ahead ?? 0} ahead`);
      if ((clone.behind ?? 0) > 0) state.push(`${clone.behind ?? 0} behind`);
      if (clone.unpushedBranches.length > 0) {
        state.push(`only here: ${clone.unpushedBranches.join(', ')}`);
      }
      const branch = clone.branch ?? '(detached)';
      lines.push(`  ${clone.path}  ${branch}  ${state.length === 0 ? 'clean' : state.join(', ')}`);
    }
  }

  const facts2: string[] = [];
  if (row.ci.state !== 'none') {
    const on = row.ci.branch === null ? '' : ` on ${row.ci.branch}`;
    const when = row.ci.at === null ? '' : `, ${age(row.ci.at, now)} ago`;
    facts2.push(`CI ${row.ci.state}${on}${when}`);
  }
  if (detail.pullRequests.length > 0) {
    facts2.push(
      `${detail.pullRequests.length} open pull ${detail.pullRequests.length === 1 ? 'request' : 'requests'} that involve you`,
    );
  }
  if (detail.hidden > 0) facts2.push(`${detail.hidden} put away`);
  if (facts2.length > 0) lines.push('', facts2.join(' · '));
  return lines;
}

function localWords(row: RepoRow): string {
  const { local } = row;
  if (local === null) return '';
  const parts: string[] = [];
  const uncommitted = local.changed + local.untracked;
  if (uncommitted > 0) parts.push(`${uncommitted} uncommitted`);
  if ((local.ahead ?? 0) > 0) parts.push(`${local.ahead ?? 0} ahead`);
  if ((local.behind ?? 0) > 0) parts.push(`${local.behind ?? 0} behind`);
  if (local.unpushedBranches > 0) {
    parts.push(
      `${local.unpushedBranches} unpushed ${local.unpushedBranches === 1 ? 'branch' : 'branches'}`,
    );
  }
  return parts.length === 0 ? 'clean' : parts.join(', ');
}

const CI_WORD: Record<RepoRow['ci']['state'], string> = {
  failing: 'Failing',
  running: 'Running',
  passing: 'Passing',
  none: '',
};

/** A repository shows in the short list when something is going on in it. */
export function isBusy(row: RepoRow, now: Date): boolean {
  const recent =
    row.lastActivityAt !== null &&
    now.getTime() - Date.parse(row.lastActivityAt) < 30 * 24 * 60 * MINUTE;
  return row.needs > 0 || row.local !== null || recent;
}

/** `rp repos`: one line per repository, what needs the user first. */
export function reposLines(
  rows: readonly RepoRow[],
  { now, width, paint }: ViewOptions,
  all: boolean,
): string[] {
  const shown = all ? rows : rows.filter((row) => isBusy(row, now));
  const quiet = rows.length - shown.length;
  const more =
    quiet > 0
      ? [
          paint.dim(
            `And ${quiet} quiet ${quiet === 1 ? 'repository' : 'repositories'}: rp repos --all`,
          ),
        ]
      : [];
  if (shown.length === 0) {
    return [
      rows.length === 0 ? 'No repositories in the cache yet.' : 'Nothing is going on.',
      ...more,
    ];
  }
  const columns: Column<RepoRow>[] = [
    { head: 'Repository', cell: (row) => repoName(row.id), flexible: true },
    {
      head: 'Health',
      cell: (row) => String(row.health.score),
      right: true,
      paint: (text, row) => (row.health.grade === 'poor' ? paint.bold(text) : text),
    },
    {
      head: 'Needs you',
      cell: (row) =>
        row.urgency === null ? '' : `${row.needs} ${URGENCY_WORD[row.urgency].toLowerCase()}`,
      paint: (text, row) => urgencyPaint(paint, row.urgency)(text),
    },
    { head: 'On this machine', cell: localWords, flexible: true },
    {
      head: 'CI',
      cell: (row) => CI_WORD[row.ci.state],
      paint: (text, row) => (row.ci.state === 'failing' ? paint.bold(text) : text),
    },
    { head: 'Active', cell: (row) => age(row.lastActivityAt, now), right: true },
  ];
  return [...table(shown, columns, { width, head: paint.dim }), ...more];
}
