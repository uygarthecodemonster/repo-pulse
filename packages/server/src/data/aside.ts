import {
  KEPT_WHEN_ASIDE,
  type NeedItem,
  type Repository,
  type TrackedClone,
} from '@repo-pulse/shared';
import type { ProjectPause } from '../db/project-pauses.js';
import { folderName } from './agent-sessions.js';
import { activityOf, projectKey, type LastActivity } from './last-activity.js';
import { cloneRepoId } from './needs.js';

/*
 * Projects the user set aside. A break holds to the end of its last day on
 * the user's calendar, and, when they asked for that, only until they work
 * on the project again. What counts as their work is their own only, with
 * a team of Conductor's counted by when it was started, a pull request by
 * when it was opened and a commit only when they committed it: once the
 * break has begun, what a team already at work does, a reviewer's comment,
 * or someone merging their pull request, is not the user's doing.
 */

/** The breaks that still hold on `today`, the user's calendar day as `YYYY-MM-DD`. */
export function pausesInEffect(
  pauses: readonly ProjectPause[],
  activity: ReadonlyMap<string, LastActivity>,
  today: string,
): ProjectPause[] {
  return pauses.filter((pause) => {
    if (today > pause.until) return false;
    if (!pause.endsOnActivity) return true;
    const last = activityOf(activity, pause.repo);
    return last === null || Date.parse(last.at) <= Date.parse(pause.since);
  });
}

/**
 * Finds a project's break, however its id is spelled: a repository's
 * without case, a clone's folder with either slash.
 */
export function asideFinder<T extends { repo: string }>(
  aside: readonly T[],
): (repo: string) => T | null {
  const byKey = new Map(aside.map((entry) => [projectKey(entry.repo), entry]));
  return (repo) => (byKey.size === 0 ? null : (byKey.get(projectKey(repo)) ?? null));
}

/**
 * The needs a break leaves on the page: all of those of projects not set
 * aside, and of those set aside only what must not wait (see
 * {@link KEPT_WHEN_ASIDE}).
 */
export function withoutAside(
  needs: readonly NeedItem[],
  aside: readonly { repo: string }[],
): NeedItem[] {
  const find = asideFinder(aside);
  return needs.filter((need) => KEPT_WHEN_ASIDE.includes(need.kind) || find(need.repo) === null);
}

/** A project's short name, as its tile shows it. */
export function projectName(
  repo: string,
  repos: readonly Pick<Repository, 'id' | 'name'>[],
  clones: readonly TrackedClone[],
): string {
  const known = repos.find((entry) => entry.id === repo);
  if (known !== undefined) return known.name;
  const clone = clones.find((entry) => cloneRepoId(entry) === repo);
  if (clone !== undefined) return clone.name;
  return repo.startsWith('local:')
    ? folderName(repo.slice('local:'.length))
    : (repo.split('/').at(-1) ?? repo);
}
