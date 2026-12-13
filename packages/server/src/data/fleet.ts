import {
  compareUrgency,
  FLEET_STATES,
  type FleetState,
  type FleetTile,
  type Mission,
  type MovingItem,
  type NeedItem,
  type ProjectAside,
  type Repository,
  type TrackedClone,
} from '@repo-pulse/shared';
import { asideFinder } from './aside.js';
import { cloneRepoId } from './needs.js';

export interface FleetInput {
  repos: readonly Repository[];
  clones: readonly TrackedClone[];
  needs: readonly NeedItem[];
  moving: readonly MovingItem[];
  /** Conductor's missions at work (not held, not waiting for the user), while what it said is live; none otherwise. */
  missions?: readonly Pick<Mission, 'repo' | 'budgets'>[];
  /** The projects the user set aside. */
  aside?: readonly Pick<ProjectAside, 'repo' | 'reason' | 'until'>[];
  now: Date;
}

/** A repository with nothing to do and no activity for this long is drawn as asleep. */
export const ASLEEP_AFTER_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/**
 * One tile per repository and per local-only clone, coloured by the most
 * urgent thing in it, and ordered so that the tiles that are lit come first.
 * A project set aside is drawn as that unless something it still shows
 * needs the user, even while something moves there: the user chose to
 * leave it, and the tile says so. It comes last.
 */
export function buildFleet({
  repos,
  clones,
  needs,
  moving,
  missions = [],
  aside = [],
  now,
}: FleetInput): FleetTile[] {
  const urgency = new Map<string, NeedItem['urgency']>();
  const needCount = new Map<string, number>();
  for (const need of needs) {
    const worst = urgency.get(need.repo);
    if (worst === undefined || compareUrgency(need.urgency, worst) < 0)
      urgency.set(need.repo, need.urgency);
    needCount.set(need.repo, (needCount.get(need.repo) ?? 0) + 1);
  }
  const movingCount = new Map<string, number>();
  for (const item of moving) movingCount.set(item.repo, (movingCount.get(item.repo) ?? 0) + 1);
  // The agents Conductor says are live in each of its teams there.
  const agentCount = new Map<string, number>();
  for (const { repo, budgets } of missions) {
    const live = Math.round(budgets.liveAgents?.used ?? 0);
    if (live > 0) agentCount.set(repo, (agentCount.get(repo) ?? 0) + live);
  }

  const lastActive = new Map<string, string>();
  const seen = (id: string, at: string | null) => {
    if (at !== null && at > (lastActive.get(id) ?? '')) lastActive.set(id, at);
  };
  for (const repo of repos) seen(repo.id, repo.pushedAt);
  for (const clone of clones) seen(cloneRepoId(clone), clone.lastCommitAt);

  const cutoff = new Date(now.getTime() - ASLEEP_AFTER_DAYS * DAY).toISOString();
  const asideOf = asideFinder(aside);
  const tile = (id: string, name: string, isPrivate: boolean): FleetTile => {
    const away = asideOf(id);
    const state: FleetState =
      urgency.get(id) ??
      (away !== null
        ? 'aside'
        : (movingCount.get(id) ?? 0) > 0
          ? 'moving'
          : (lastActive.get(id) ?? '') >= cutoff
            ? 'quiet'
            : 'asleep');
    return {
      repo: id,
      name,
      state,
      needs: needCount.get(id) ?? 0,
      moving: movingCount.get(id) ?? 0,
      agents: agentCount.get(id) ?? 0,
      isPrivate,
      aside: away === null ? null : { reason: away.reason, until: away.until },
    };
  };

  const known = new Set(repos.map((repo) => repo.id));
  const tiles = [
    ...repos.map((repo) => tile(repo.id, repo.name, repo.visibility !== 'public')),
    // A clone with no repository on GitHub is still a project, and it is on this machine only.
    ...clones
      .filter((clone) => !known.has(cloneRepoId(clone)))
      .map((clone) => tile(cloneRepoId(clone), clone.name, true)),
  ];
  const unique = [...new Map(tiles.map((entry) => [entry.repo, entry])).values()];

  return unique.sort(
    (a, b) =>
      FLEET_STATES.indexOf(a.state) - FLEET_STATES.indexOf(b.state) ||
      b.needs - a.needs ||
      (lastActive.get(b.repo) ?? '').localeCompare(lastActive.get(a.repo) ?? '') ||
      a.name.localeCompare(b.name),
  );
}
