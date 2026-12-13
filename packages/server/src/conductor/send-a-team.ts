import { createHash } from 'node:crypto';
import type { Repository } from '@repo-pulse/shared';

/*
 * "Send a team": a link to Conductor's page for a new mission, filled in
 * with the project and a task in repo-pulse's own fixed words. It only
 * opens that page; the user starts the team there, or not (contract §3).
 * repo-pulse never asks Conductor to start anything itself.
 *
 * The project is named as GitHub writes it, from the repositories table,
 * so Conductor can match it to a project it knows whatever case the user
 * typed. A folder on this machine is never sent: it is not a project
 * Conductor can know, and its path is nobody else's business.
 */

/** What the action is called wherever it is offered. */
export const SEND_A_TEAM = 'Send a team';

/** The longest task the link carries, in characters. */
export const TASK_MAX = 500;

/** The form of a ref: `n` and 15 hex digits, which is what {@link needRef} makes. */
export const REF_PATTERN = /^n[0-9a-f]{15}$/;

/**
 * A short, stable name for a need that a link can carry instead of its id,
 * which may hold a folder's path. Conductor gives it back to
 * `GET /api/v1/needs/<ref>` to confirm where the link came from.
 */
export function needRef(needId: string): string {
  return `n${createHash('sha256').update(needId).digest('hex').slice(0, 15)}`;
}

/** The repositories the link may name, as the cache knows them. */
export type TeamRepos = readonly Pick<Repository, 'id' | 'owner' | 'name' | 'isArchived'>[];

/**
 * The link to Conductor's page for a new mission on a repository, or null
 * when there is none to give: Conductor is off, the project is not a
 * repository on GitHub that the cache knows, or it is archived and takes
 * no more changes. `ref` is the need's id, when the link is offered on one.
 */
export function sendTeamLink(
  conductorUrl: string,
  repos: TeamRepos,
  repo: string,
  task: string,
  needId: string | null = null,
): string | null {
  if (conductorUrl === '' || repo.startsWith('local:')) return null;
  const key = repo.toLowerCase();
  const known = repos.find((entry) => entry.id === key);
  if (known === undefined || known.isArchived || known.owner === '' || known.name === '') {
    return null;
  }
  const url = new URL('/missions/new', conductorUrl);
  url.search = linkQuery([
    ['repo', `${known.owner}/${known.name}`],
    // Cut without leaving half a character behind.
    ['task', task.slice(0, TASK_MAX).replace(/[\uD800-\uDBFF]$/, '')],
    ['source', 'repo-pulse'],
    ...(needId === null ? [] : [['ref', needRef(needId)] as const]),
  ]);
  return url.toString();
}

/**
 * Half of a character whose other half is missing. A mission's name comes
 * from Conductor's JSON, which can carry one, and encodeURIComponent throws
 * on it; it becomes U+FFFD, as URLSearchParams would write it.
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * A query with every value percent-encoded as UTF-8, a space as `%20`, as
 * the contract asks (§3). URLSearchParams writes a space as `+`, which only
 * a form decoder reads back as a space: a Conductor that decodes each value
 * on its own would show "Work+on+harbor-api.". A `+` in the text itself is
 * written `%2B`, so it is never mistaken for a space either way.
 */
function linkQuery(fields: readonly (readonly [string, string])[]): string {
  const encode = (text: string): string =>
    encodeURIComponent(text.replace(LONE_SURROGATE, '\uFFFD'));
  return fields.map(([name, value]) => `${encode(name)}=${encode(value)}`).join('&');
}

/** The task for a repository the user opens on its page. */
export const workTask = (name: string): string => `Work on ${name}.`;

/** The task for a project that has gone quiet, with how long in words: "4 weeks". */
export const quietTask = (name: string, quietFor: string): string =>
  `Pick up ${name} again: it has been quiet for ${quietFor}.`;

/** The task for a mission that has stalled, by its name. */
export const stalledTask = (mission: string): string =>
  `Take over from the stalled mission ${mission}.`;
