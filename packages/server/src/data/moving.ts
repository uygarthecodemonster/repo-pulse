import {
  MOVING_KINDS,
  type AgentSession,
  type CiRun,
  type MovingItem,
  type NeedItem,
  type PullRequest,
  type TrackedClone,
} from '@repo-pulse/shared';
import type { StoredMission } from '../conductor/store.js';
import { buildMissionMoving } from './mission-moving.js';
import { cloneRepoId, missionLinkOf } from './needs.js';

/** What Conductor's teams are doing, while what it said is live. */
export interface MovingConductor {
  /** The missions that may still be under way, gone ones included: those are left out. */
  missions: readonly StoredMission[];
  /** Whether everything is on hold in Conductor. */
  onHold: boolean;
  /** Whether Conductor's kill switch was used. */
  killed: boolean;
}

export interface MovingInput {
  pullRequests: readonly PullRequest[];
  clones: readonly TrackedClone[];
  /** Newest first. */
  runs: readonly CiRun[];
  /** What already needs the user: nothing is shown in two states at once. */
  needs: readonly NeedItem[];
  /** The sessions of coding agents, when there are any. Only the ones at work matter here. */
  agents?: readonly AgentSession[];
  /** The page in Conductor of each mission a session is marked for, by its id, when there is a Conductor to link to. */
  missionLinks?: ReadonlyMap<string, string>;
  /** Conductor's teams, or null while it is off or not live: then none of them moves. */
  conductor?: MovingConductor | null;
  now: Date;
}

const HOUR = 60 * 60 * 1000;
/** A run that started longer ago than this and never ended is not shown as running. */
const RUNNING_FOR_AT_MOST = 6 * HOUR;

const plural = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? '' : 's'}`;

/**
 * Work in flight, and work that waits on someone other than the user:
 * Conductor's teams, agents at work and running CI first, then the user's
 * pull requests that are with reviewers, then local work that is still
 * fresh, and last the teams Conductor holds.
 */
export function buildMoving({
  pullRequests,
  clones,
  runs,
  needs,
  agents = [],
  missionLinks,
  conductor = null,
  now,
}: MovingInput): MovingItem[] {
  const subject = (need: NeedItem) => need.id.slice(need.id.indexOf(':') + 1);
  const needed = new Set(needs.map(subject));
  const items: MovingItem[] = [];

  if (conductor !== null) {
    items.push(
      ...buildMissionMoving({
        // A mission Conductor no longer lists is not taken as under way.
        missions: conductor.missions.filter((mission) => !mission.gone),
        // Mission ids are only compared with the missions' own needs, not with pull requests or clones.
        needed: new Set(needs.filter((need) => need.kind.startsWith('mission-')).map(subject)),
        onHold: conductor.onHold,
        killed: conductor.killed,
        now,
      }),
    );
  }

  for (const agent of agents) {
    if (agent.state !== 'working') continue;
    items.push({
      id: `agent-working:${agent.id}`,
      kind: 'agent-working',
      repo: agent.repo ?? `local:${agent.folder}`,
      title:
        agent.title ??
        (agent.branch === null ? 'Agent at work' : `Agent at work on ${agent.branch}`),
      detail: `${plural(agent.toolCalls, 'tool call')} so far`,
      since: agent.activeSince,
      // An agent does not say how far along it is.
      progress: null,
      // A team's session shown with the user's own leads to its mission in Conductor.
      url: missionLinkOf(agent, missionLinks),
      team: null,
    });
  }

  for (const run of runs) {
    const elapsed = now.getTime() - Date.parse(run.startedAt);
    if (run.state !== 'running' || elapsed > RUNNING_FOR_AT_MOST) continue;
    const usual = usualSeconds(runs, run);
    items.push({
      id: `ci-running:${String(run.id)}`,
      kind: 'ci-running',
      repo: run.repo,
      title: run.branch === null ? run.workflow : `${run.workflow} on ${run.branch}`,
      detail: usual === null ? 'Running' : `Usually takes ${minutes(usual)}`,
      since: run.startedAt,
      // Never shown as finished before it is: an estimate stops short of the end.
      progress: usual === null ? null : Math.min(0.95, Math.max(0.02, elapsed / 1000 / usual)),
      url: run.url,
      team: null,
    });
  }

  for (const pr of pullRequests) {
    if (pr.state !== 'open' || !pr.involvement.mine || needed.has(pr.id)) continue;
    const ready = pr.reviewDecision === 'approved' && pr.checks !== 'running';
    const waitingOn =
      pr.requestedReviewers.length > 0
        ? `Waiting on ${pr.requestedReviewers.slice(0, 3).join(', ')}`
        : 'Waiting for a review';
    items.push({
      id: `pr:${pr.id}`,
      kind: pr.isDraft ? 'draft' : ready ? 'ready-to-merge' : 'in-review',
      repo: pr.repo,
      title: pr.title,
      detail: pr.isDraft
        ? 'Draft'
        : ready
          ? 'Approved, ready to merge'
          : pr.checks === 'running'
            ? `${waitingOn}, checks running`
            : waitingOn,
      since: pr.updatedAt,
      progress: null,
      url: pr.url,
      team: null,
    });
  }

  for (const clone of clones) {
    const dirty = clone.changed + clone.untracked;
    const commits = clone.ahead ?? 0;
    const since = [clone.dirtySince, clone.unpushedSince].filter((at) => at !== null).sort()[0];
    if (since === undefined || needed.has(clone.path) || needed.has(`clone:${clone.path}`))
      continue;
    const parts = [
      dirty > 0 ? plural(dirty, 'changed file') : null,
      commits > 0 ? `${plural(commits, 'commit')} not pushed yet` : null,
      commits === 0 && dirty === 0 ? 'A branch not pushed yet' : null,
    ].filter((part) => part !== null);
    items.push({
      id: `branch:${clone.path}`,
      kind: 'branch',
      repo: cloneRepoId(clone),
      title: clone.branch ?? 'Detached HEAD',
      detail: parts.join(', '),
      since,
      progress: null,
      url: null,
      team: null,
    });
  }

  return items.sort(
    (a, b) =>
      MOVING_KINDS.indexOf(a.kind) - MOVING_KINDS.indexOf(b.kind) ||
      b.since.localeCompare(a.since) ||
      a.id.localeCompare(b.id),
  );
}

/** The median duration of the finished runs of the same workflow, or null when there are too few. */
function usualSeconds(runs: readonly CiRun[], run: CiRun): number | null {
  const durations = runs
    .filter((other) => other.repo === run.repo && other.workflow === run.workflow)
    .flatMap((other) =>
      other.durationSeconds !== null && other.durationSeconds > 0 ? [other.durationSeconds] : [],
    )
    .slice(0, 20)
    .sort((a, b) => a - b);
  if (durations.length < 3) return null;
  return durations[Math.floor(durations.length / 2)] ?? null;
}

function minutes(seconds: number): string {
  return seconds < 90 ? 'about a minute' : `about ${String(Math.round(seconds / 60))} minutes`;
}
