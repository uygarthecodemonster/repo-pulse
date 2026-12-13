import { OPEN_MISSION_STATES, type Mission, type MovingItem } from '@repo-pulse/shared';
import { duration, money } from './mission-words.js';

/*
 * Conductor's teams in flight, as moving work: one at work, or one that
 * Conductor holds. Only shown while what Conductor said is live: a team
 * that was running ten minutes ago may have stopped since. Every name here
 * is Conductor's, cleaned on the way in.
 */

export interface MissionMovingInput {
  /** The missions that may still be under way, as last read: none that Conductor no longer lists. */
  missions: readonly Mission[];
  /** The missions that already need the user: nothing is shown in two states at once. */
  needed: ReadonlySet<string>;
  /** Whether everything is on hold in Conductor. */
  onHold: boolean;
  /** Whether Conductor's kill switch was used. */
  killed: boolean;
  now: Date;
}

/** Where a mission's team is shown on the Agents page. */
export const teamPage = (id: string) => `/agents#mission-${id}`;

/**
 * The missions at work and the ones Conductor holds, unsorted. A running
 * mission that has stalled is not at work; it needs the user instead.
 */
export function buildMissionMoving({
  missions,
  needed,
  onHold,
  killed,
  now,
}: MissionMovingInput): MovingItem[] {
  const items: MovingItem[] = [];
  for (const mission of missions) {
    if (needed.has(mission.id) || !OPEN_MISSION_STATES.includes(mission.state)) continue;
    const base = {
      repo: mission.repo,
      title: mission.name,
      since: mission.startedAt,
      url: mission.link,
      team: teamPage(mission.id),
    };
    const held = heldWords(mission, onHold, killed);
    if (held !== null) {
      // A held team goes nowhere, so it has no bar of how far along it is.
      items.push({
        id: `mission-held:${mission.id}`,
        kind: 'mission-held',
        ...base,
        detail: held,
        progress: null,
      });
    } else if (mission.state === 'running' && !mission.stalled) {
      items.push({
        id: `mission-running:${mission.id}`,
        kind: 'mission-running',
        ...base,
        detail: runningWords(mission, now),
        progress: progressOf(mission),
      });
    }
  }
  return items;
}

/** Why a mission is held, or null when it is not. The kill switch says the most, then a hold on everything. */
function heldWords(mission: Mission, onHold: boolean, killed: boolean): string | null {
  if (killed) return "Conductor's kill switch was used";
  if (onHold) return 'Everything is on hold in Conductor';
  return mission.state === 'held' ? 'Paused in Conductor' : null;
}

/** Where a running team stands: "3 of 7 agents done · $2.40 of $10.00 (est.) · progress 2 min ago". */
function runningWords({ progress, budgets, lastProgressAt }: Mission, now: Date): string {
  const spend = budgets.spendUsd;
  const parts = [
    progress === null
      ? null
      : progress.agentsTotal > 0
        ? `${String(progress.agentsDone)} of ${String(progress.agentsTotal)} agents done`
        : progress.stepsTotal > 0
          ? `${String(progress.stepsDone)} of ${String(progress.stepsTotal)} steps done`
          : null,
    spend === null
      ? null
      : `${money(spend.used)}${spend.limit === null ? ' spent' : ` of ${money(spend.limit)}`}${
          budgets.spendEstimated ? ' (est.)' : ''
        }`,
    lastProgressAt === null
      ? null
      : `progress ${duration(now.getTime() - Date.parse(lastProgressAt))} ago`,
  ].filter((part) => part !== null);
  const line = parts.join(' · ');
  return line === '' ? 'Running' : `${line.charAt(0).toUpperCase()}${line.slice(1)}`;
}

/**
 * How far along a team is, by its agents that are done, else by its steps.
 * Never shown as finished before it is: an estimate stops short of the end.
 */
function progressOf({ progress }: Mission): number | null {
  if (progress === null) return null;
  const [done, total] =
    progress.agentsTotal > 0
      ? [progress.agentsDone, progress.agentsTotal]
      : [progress.stepsDone, progress.stepsTotal];
  if (total === 0) return null;
  return Math.min(0.95, Math.max(0.02, done / total));
}
