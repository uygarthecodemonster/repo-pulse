import type {
  CiRun,
  FeedEntry,
  Finding,
  FindingSeverity,
  PullRequest,
  RepoDetail,
  TrackedClone,
} from '@repo-pulse/shared';
import { plural } from '../lib/time';
import type { GlyphKind } from '../ui/glyph';

export interface Standing {
  glyph: GlyphKind;
  text: string;
}

/** Where an open pull request stands: the one thing that most decides what happens to it next. */
export function standingOf(pr: PullRequest): Standing {
  if (pr.mergeable === 'conflicting')
    return { glyph: 'warn', text: `Conflicts with ${pr.baseRef}` };
  if (pr.checks === 'failing') return { glyph: 'fail', text: 'Checks failing' };
  if (pr.reviewDecision === 'changes-requested')
    return { glyph: 'warn', text: 'Changes requested' };
  if (pr.isDraft) return { glyph: 'none', text: 'Draft' };
  if (pr.checks === 'running') return { glyph: 'run', text: 'Checks running' };
  if (pr.reviewDecision === 'approved') return { glyph: 'ok', text: 'Approved' };
  if (pr.reviewDecision === 'review-required' || pr.requestedReviewers.length > 0) {
    return { glyph: 'wait', text: 'Waiting for review' };
  }
  return { glyph: 'none', text: 'Open' };
}

/** What is different in a clone from a clean, pushed one. Empty when nothing is. */
export function cloneWords(clone: TrackedClone): string[] {
  const words: string[] = [];
  if (clone.conflicted > 0) words.push(`${clone.conflicted} in conflict`);
  if (clone.changed > 0) {
    words.push(
      clone.staged > 0
        ? `${clone.changed} changed, ${clone.staged} staged`
        : `${clone.changed} changed`,
    );
  }
  if (clone.untracked > 0) words.push(`${clone.untracked} untracked`);
  if ((clone.ahead ?? 0) > 0) words.push(`${clone.ahead} to push`);
  if ((clone.behind ?? 0) > 0) words.push(`${clone.behind} to pull`);
  if (clone.stashes > 0) words.push(plural(clone.stashes, 'stash', 'stashes'));
  return words;
}

export interface BranchRow {
  name: string;
  /** True when a clone on this machine has it checked out. */
  checkedOut: boolean;
  /** True when its commits exist only on this machine. */
  localOnly: boolean;
  pullRequest: { number: number; url: string; title: string } | null;
}

/**
 * The branches the cache knows of: those checked out in a clone, those that
 * exist only on this machine, and those with an open pull request. What is
 * at risk comes first.
 */
export function branchesOf(detail: Pick<RepoDetail, 'clones' | 'pullRequests'>): BranchRow[] {
  const rows = new Map<string, BranchRow>();
  const row = (name: string): BranchRow => {
    let found = rows.get(name);
    if (found === undefined) {
      found = { name, checkedOut: false, localOnly: false, pullRequest: null };
      rows.set(name, found);
    }
    return found;
  };
  for (const clone of detail.clones) {
    if (clone.branch !== null) row(clone.branch).checkedOut = true;
    for (const name of clone.unpushedBranches) row(name).localOnly = true;
  }
  for (const pr of detail.pullRequests) {
    if (pr.state !== 'open') continue;
    row(pr.headRef).pullRequest ??= { number: pr.number, url: pr.url, title: pr.title };
  }
  const rank = (branch: BranchRow) => (branch.localOnly ? 0 : branch.checkedOut ? 1 : 2);
  return [...rows.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export interface Person {
  login: string;
  /** How many entries of the feed are theirs. */
  count: number;
  lastAt: string;
}

/** Who did something here lately, the most active first. The feed is newest first. */
export function peopleOf(feed: readonly FeedEntry[]): Person[] {
  const people = new Map<string, Person>();
  for (const entry of feed) {
    const person = people.get(entry.actor);
    if (person === undefined)
      people.set(entry.actor, { login: entry.actor, count: 1, lastAt: entry.at });
    else person.count += 1;
  }
  return [...people.values()].sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
}

export interface TrendBar {
  id: number;
  seconds: number;
  failed: boolean;
  url: string;
  at: string;
}

export interface CiTrend {
  /** Finished runs that took a known time, oldest first. */
  bars: TrendBar[];
  /** The middle duration of the bars, or null when there are none. */
  median: number | null;
  latest: number | null;
  /** How the newer half compares with the older half. Null with too few runs to say. */
  direction: 'slower' | 'faster' | 'steady' | null;
  failed: number;
}

function middle(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[half] ?? null)
    : ((sorted[half - 1] ?? 0) + (sorted[half] ?? 0)) / 2;
}

/** A change of less than this share of the older median is not called a change. */
const STEADY = 0.15;

/** How long the runs took, and whether that is changing. `runs` is newest first. */
export function ciTrend(runs: readonly CiRun[], limit = 30): CiTrend {
  const bars = runs
    .filter(
      (run) => run.durationSeconds !== null && (run.state === 'passing' || run.state === 'failing'),
    )
    .slice(0, limit)
    .map((run) => ({
      id: run.id,
      seconds: run.durationSeconds ?? 0,
      failed: run.state === 'failing',
      url: run.url,
      at: run.updatedAt,
    }))
    .reverse();
  const seconds = bars.map((bar) => bar.seconds);
  const half = Math.floor(bars.length / 2);
  const [older, newer] = [
    middle(seconds.slice(0, half)),
    middle(seconds.slice(bars.length - half)),
  ];
  let direction: CiTrend['direction'] = null;
  if (bars.length >= 6 && older !== null && newer !== null && older > 0) {
    const change = (newer - older) / older;
    direction = change > STEADY ? 'slower' : change < -STEADY ? 'faster' : 'steady';
  }
  return {
    bars,
    median: middle(seconds),
    latest: seconds.at(-1) ?? null,
    direction,
    failed: bars.filter((bar) => bar.failed).length,
  };
}

const WEEK_LABEL = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** The Monday each of the last `count` weeks began on, oldest first, as short dates. */
export function weekStarts(now: Date, count: number): string[] {
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - ((now.getDay() + 6) % 7),
  );
  return Array.from({ length: count }, (_, index) =>
    WEEK_LABEL.format(
      new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * (count - 1 - index)),
    ),
  );
}

/** How a finding is drawn: an error blocks a commit, a warning does not, the rest is a note. */
export const SEVERITY_GLYPH: Record<FindingSeverity, GlyphKind> = {
  error: 'fail',
  warning: 'warn',
  info: 'none',
};

export interface FileFindings {
  path: string;
  findings: Finding[];
}

/** What preflight found, file by file, in the order the files first appear. */
export function byFile(findings: readonly Finding[]): FileFindings[] {
  const files: FileFindings[] = [];
  for (const finding of findings) {
    const file = files.find((entry) => entry.path === finding.path);
    if (file === undefined) files.push({ path: finding.path, findings: [finding] });
    else file.findings.push(finding);
  }
  return files;
}

/** The address that opens the file of a finding in the editor, on its line when it has one. */
export function findingHref(clone: string, finding: Pick<Finding, 'path' | 'line'>): string {
  const file = `${clone.replace(/[\\/]+$/, '')}/${finding.path}`.replaceAll('\\', '/');
  return `vscode://file/${encodeURI(file)}${finding.line === null ? '' : `:${String(finding.line)}`}`;
}

/** What was found, in a few words: the secrets on their own, because they are what cannot wait. */
export function findingsWords(findings: readonly Finding[]): string {
  const secrets = findings.filter((finding) => finding.secret).length;
  const others = findings.length - secrets;
  if (secrets === 0) return plural(others, 'finding');
  if (others === 0) return plural(secrets, 'secret');
  return `${plural(secrets, 'secret')}, ${String(others)} other ${others === 1 ? 'finding' : 'findings'}`;
}
