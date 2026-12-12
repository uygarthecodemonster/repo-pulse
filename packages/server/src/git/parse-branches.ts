/** A local branch and how it stands against the branch it tracks. */
export interface LocalBranch {
  name: string;
  /** The branch it tracks, such as `origin/main`, or null when it tracks nothing. */
  upstream: string | null;
  /** True when it tracks a branch that no longer exists, usually because it was merged and deleted. */
  upstreamGone: boolean;
  ahead: number;
  behind: number;
  /** When its newest commit was made, as ISO 8601 text. */
  lastCommitAt: string | null;
}

const FIELDS = ['refname:short', 'upstream:short', 'upstream:track', 'committerdate:iso-strict'];

/** The arguments that produce the output {@link parseBranches} reads: one branch per line, fields separated by NUL. */
export const BRANCH_ARGS = [
  'for-each-ref',
  `--format=${FIELDS.map((field) => `%(${field})`).join('%00')}`,
  'refs/heads',
];

/** Reads the local branches. Lines may end in LF or CRLF. */
export function parseBranches(output: string): LocalBranch[] {
  const branches: LocalBranch[] = [];
  for (const line of output.split(/\r?\n/)) {
    const [name, upstream = '', track = '', date = ''] = line.split('\0');
    if (!name) continue;
    branches.push({
      name,
      upstream: upstream === '' ? null : upstream,
      upstreamGone: track === '[gone]',
      ahead: count(track, 'ahead'),
      behind: count(track, 'behind'),
      lastCommitAt: date === '' ? null : new Date(date).toISOString(),
    });
  }
  return branches;
}

/** Reads a number out of `[ahead 2, behind 1]`. */
function count(track: string, word: 'ahead' | 'behind'): number {
  const match = new RegExp(`${word} (\\d+)`).exec(track);
  return match ? Number(match[1]) : 0;
}

/**
 * The branches whose commits exist only on this machine: ahead of what they
 * track, or tracking nothing at all. A branch whose upstream is gone is left
 * out, because that almost always means it was merged and deleted on GitHub.
 * In a repository with no remote every branch is local by nature, so none is
 * reported; that case is shown as "local only" instead.
 */
export function unpushedBranches(branches: readonly LocalBranch[], hasRemote: boolean): string[] {
  if (!hasRemote) return [];
  return branches
    .filter((branch) => !branch.upstreamGone && (branch.upstream === null || branch.ahead > 0))
    .map((branch) => branch.name);
}
