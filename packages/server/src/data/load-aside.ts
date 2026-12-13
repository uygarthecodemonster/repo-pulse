import type { DatabaseSync } from 'node:sqlite';
import type { ProjectAside, Repository, TrackedClone } from '@repo-pulse/shared';
import { listMissionTimes } from '../conductor/store.js';
import { clearPause, listPauses } from '../db/project-pauses.js';
import { listClones } from '../git/clone-store.js';
import { listRepos } from '../github/repo-store.js';
import { pausesInEffect, projectName } from './aside.js';
import { localDay } from './calendar.js';
import { projectKey, type ActivityOptions, type LastActivity } from './last-activity.js';
import { loadLastActivity } from './load-activity.js';
import { cloneRepoId } from './needs.js';

/**
 * What ends a break early: only what the user did themselves after it
 * began, so a team's mission by when it was started, a pull request by
 * when it was opened, not by a reviewer's comment on it, and a commit on
 * GitHub only when the user committed it, not when someone else merged it.
 */
const OWN_ACTS: ActivityOptions = {
  missionsBy: 'start',
  pullRequestsBy: 'opened',
  commitsBy: 'committer',
};

/** What the cache knows of repositories and clones, when the caller has read it already. */
export interface Known {
  repos?: readonly Repository[];
  clones?: readonly TrackedClone[];
}

/**
 * The breaks that hold now, from the cache, as the page lists them. With
 * none kept, as most of the time, only the one small table is read; what
 * the user last did is read only for a break that ends on it.
 */
export function loadAside(
  db: DatabaseSync,
  now: Date,
  timeZone: string,
  { repos, clones }: Known = {},
): ProjectAside[] {
  const pauses = listPauses(db);
  if (pauses.length === 0) return [];
  const activity = pauses.some((pause) => pause.endsOnActivity)
    ? loadLastActivity(db, OWN_ACTS)
    : new Map<string, LastActivity>();
  const held = pausesInEffect(pauses, activity, localDay(now, timeZone));
  if (held.length === 0) return [];
  const knownRepos = repos ?? listRepos(db);
  const knownClones = clones ?? listClones(db);
  return held.map(({ repo, reason, until, endsOnActivity }) => ({
    repo,
    name: projectName(repo, knownRepos, knownClones),
    reason,
    until,
    endsOnActivity,
  }));
}

/** Forgets the breaks that are over. Returns how many there were. */
export function removeEndedPauses(db: DatabaseSync, now: Date, timeZone: string): number {
  const pauses = listPauses(db);
  if (pauses.length === 0) return 0;
  const held = new Set(
    pausesInEffect(pauses, loadLastActivity(db, OWN_ACTS), localDay(now, timeZone)).map(
      (pause) => pause.repo,
    ),
  );
  let removed = 0;
  for (const pause of pauses) {
    if (!held.has(pause.repo) && clearPause(db, pause.repo)) removed += 1;
  }
  return removed;
}

/**
 * The id under which the cache knows a project, however it was spelled: a
 * repository, a clone on this machine, or a project one of Conductor's
 * missions worked on. Null for a project it does not know.
 */
export function knownProject(db: DatabaseSync, repo: string): string | null {
  const key = projectKey(repo);
  const ids = [
    ...listRepos(db).map((entry) => entry.id),
    ...listClones(db).map(cloneRepoId),
    ...listMissionTimes(db).map((mission) => mission.repo),
  ];
  return ids.find((id) => id === repo) ?? ids.find((id) => projectKey(id) === key) ?? null;
}
