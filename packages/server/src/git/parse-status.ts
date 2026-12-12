/** What `git status` says about a working tree, as counts. No file name is kept. */
export interface StatusSummary {
  /** The branch that is checked out, or null when HEAD is detached. */
  branch: string | null;
  /** The commit that is checked out, or null in a repository with no commits yet. */
  oid: string | null;
  /** The branch this one tracks, such as `origin/main`, or null when it tracks nothing. */
  upstream: string | null;
  /** Commits here that the upstream does not have. Null when there is no upstream to compare with. */
  ahead: number | null;
  /** Commits on the upstream that are not here. Null when there is no upstream to compare with. */
  behind: number | null;
  /** Tracked files with any uncommitted change, staged or not. */
  changed: number;
  /** Of those, the files with changes staged for the next commit. */
  staged: number;
  /** Files in a merge conflict. They are counted in `changed` as well. */
  conflicted: number;
  /** Untracked files, and untracked folders counted once each. */
  untracked: number;
}

/** The arguments that produce the output {@link parseStatus} reads. */
export const STATUS_ARGS = [
  'status',
  '--porcelain=v2',
  '--branch',
  '-z',
  '--untracked-files=normal',
];

/**
 * Reads `git status --porcelain=v2 --branch -z`. The `-z` form separates
 * entries with NUL and never quotes or escapes a path, so file names with
 * spaces, quotes, non-ASCII letters or line breaks cannot confuse it, and
 * the line endings of the platform do not matter.
 */
export function parseStatus(output: string): StatusSummary {
  const summary: StatusSummary = {
    branch: null,
    oid: null,
    upstream: null,
    ahead: null,
    behind: null,
    changed: 0,
    staged: 0,
    conflicted: 0,
    untracked: 0,
  };

  const entries = output.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? '';
    const [kind, ...fields] = entry.split(' ');
    switch (kind) {
      case '#':
        readHeader(summary, fields);
        break;
      case '1':
        countChange(summary, fields[0]);
        break;
      case '2':
        countChange(summary, fields[0]);
        // A rename or copy is followed by the path it came from, as an entry of its own.
        i += 1;
        break;
      case 'u':
        summary.changed += 1;
        summary.conflicted += 1;
        break;
      case '?':
        summary.untracked += 1;
        break;
      default:
        // Ignored files, the empty entry after the last NUL, and anything a newer git adds.
        break;
    }
  }
  return summary;
}

function readHeader(summary: StatusSummary, [name, ...values]: string[]): void {
  const value = values.join(' ');
  if (name === 'branch.oid') summary.oid = value === '(initial)' ? null : value;
  if (name === 'branch.head') summary.branch = value === '(detached)' ? null : value;
  if (name === 'branch.upstream') summary.upstream = value;
  if (name === 'branch.ab') {
    const match = /^\+(\d+) -(\d+)$/.exec(value);
    if (match) {
      summary.ahead = Number(match[1]);
      summary.behind = Number(match[2]);
    }
  }
}

/** `xy` is two letters: the staged state and the working-tree state. A dot means unchanged. */
function countChange(summary: StatusSummary, xy: string | undefined): void {
  summary.changed += 1;
  if (xy !== undefined && !xy.startsWith('.')) summary.staged += 1;
}
