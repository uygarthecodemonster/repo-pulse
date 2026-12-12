import type { PullSummary, RepoRow } from '@repo-pulse/shared';
import { repoPath } from '../repos/marks';

export type JumpKind = 'view' | 'repo' | 'pull' | 'help';

/** One place the palette can take the user to. */
export interface Jump {
  id: string;
  kind: JumpKind;
  /** What it is called. */
  label: string;
  /** What tells it from the others: a repository's owner, a pull request's repository and number. */
  detail: string;
  /** A view of this page, or an address on GitHub. */
  to: string;
  /** True when it opens outside repo-pulse, in a new tab. */
  external: boolean;
  /** What a search is matched against, in lower case. */
  words: string;
}

/** The address the list of keyboard shortcuts is known by in the palette. It is not a page. */
export const HELP = '?';

const KIND_ORDER: readonly JumpKind[] = ['view', 'repo', 'pull', 'help'];

/** Everything the palette can go to: the views, every repository, and every open pull request. */
export function jumpsOf(
  views: readonly { to: string; label: string }[],
  repos: readonly Pick<RepoRow, 'id' | 'name' | 'owner' | 'language'>[],
  pulls: readonly PullSummary[],
): Jump[] {
  const jump = (entry: Omit<Jump, 'words'>, more = ''): Jump => ({
    ...entry,
    words: `${entry.label} ${entry.detail} ${more}`.toLowerCase(),
  });
  return [
    ...views.map((view) =>
      jump({
        id: `view:${view.to}`,
        kind: 'view',
        label: view.label,
        detail: '',
        to: view.to,
        external: false,
      }),
    ),
    ...repos.map((repo) =>
      jump(
        {
          id: `repo:${repo.id}`,
          kind: 'repo',
          label: repo.name,
          detail: repo.owner ?? 'On this machine only',
          to: repoPath(repo.id),
          external: false,
        },
        `${repo.owner ?? ''}/${repo.name} ${repo.language ?? ''}`,
      ),
    ),
    ...pulls.map((pull) =>
      jump(
        {
          id: `pull:${pull.id}`,
          kind: 'pull',
          label: pull.title,
          detail: `${pull.repo.split('/')[1] ?? pull.repo} #${pull.number}`,
          to: pull.url,
          external: true,
        },
        `${pull.repo} ${pull.author} pr pull request`,
      ),
    ),
    jump(
      {
        id: 'help',
        kind: 'help',
        label: 'Keyboard shortcuts',
        detail: '',
        to: HELP,
        external: false,
      },
      'keys help',
    ),
  ];
}

/** How well one word of the search fits: 0 at the start of the name, 1 at the start of any word, 2 inside one. */
function fit(jump: Jump, word: string): number | null {
  const at = jump.words.indexOf(word);
  if (at === -1) return null;
  if (jump.label.toLowerCase().startsWith(word)) return 0;
  for (let from = at; from !== -1; from = jump.words.indexOf(word, from + 1)) {
    if (from === 0 || /[^a-z0-9]/.test(jump.words.charAt(from - 1))) return 1;
  }
  return 2;
}

/**
 * What the palette lists for what was typed. Every word typed must be found;
 * a name that starts with it comes first. With nothing typed, the list is
 * the views and the repositories that come first on the Repositories page.
 */
export function findJumps(jumps: readonly Jump[], text: string, limit = 12): Jump[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return jumps.filter((jump) => jump.kind === 'view' || jump.kind === 'repo').slice(0, limit);
  }
  const found: { jump: Jump; score: number; order: number }[] = [];
  jumps.forEach((jump, order) => {
    let score = 0;
    for (const word of words) {
      const one = fit(jump, word);
      if (one === null) return;
      score += one;
    }
    found.push({ jump, score, order });
  });
  return found
    .sort(
      (a, b) =>
        a.score - b.score ||
        KIND_ORDER.indexOf(a.jump.kind) - KIND_ORDER.indexOf(b.jump.kind) ||
        a.order - b.order,
    )
    .slice(0, limit)
    .map((entry) => entry.jump);
}
