import type { ProjectAside } from './aside.js';
import type { Urgency } from './state.js';
import type { IsoDateTime } from './time.js';

/**
 * How an action is carried out. repo-pulse never writes to GitHub, so an
 * action can only take the user somewhere or hand them something.
 */
export const ACTION_METHODS = ['link', 'copy', 'editor'] as const;
export type ActionMethod = (typeof ACTION_METHODS)[number];

/** The next step for an item: a button that names a verb and its object. */
export interface Action {
  /** A verb and its object, such as "Open failing job". Never "View" or "Details". */
  label: string;
  method: ActionMethod;
  /**
   * A web address for `link`, an editor address such as `vscode://file/...`
   * for `editor`, and the text to put on the clipboard for `copy`.
   */
  target: string;
}

/**
 * The kinds of thing that can need the user, in their default order of rank.
 * The `mission-` kinds are what Conductor's teams wait for: they are answered
 * in Conductor, and only raised while what it said is live. A project that
 * has gone quiet comes last: nothing in it is broken, it is only left.
 */
export const NEED_KINDS = [
  'secret',
  'agent-waiting',
  'mission-waiting',
  'review-requested',
  'checks-failing',
  'conflict',
  'changes-requested',
  'unanswered-comment',
  'mission-failed',
  'mission-stalled',
  'mission-review',
  'mission-capped',
  'unpushed',
  'uncommitted',
  'ci-failing',
  'stale-pr',
  'project-quiet',
] as const;
export type NeedKind = (typeof NEED_KINDS)[number];

/** Something only the user can unblock. It always carries its next step. */
export interface NeedItem {
  /** Stable between syncs, so a snooze or a live update can refer to it. */
  id: string;
  kind: NeedKind;
  urgency: Urgency;
  /** The id of the repository it belongs to. */
  repo: string;
  /** What it is. */
  title: string;
  /** The fact that shows it. A secret is named by type, file and line, never shown. */
  evidence: string;
  /** Why it matters. */
  risk: string;
  /** When it began to need the user. */
  since: IsoDateTime;
  primary: Action;
  more: readonly Action[];
}

/**
 * The kinds of work in flight: first what is running, then what waits on
 * other people, and last a team that Conductor holds. The `mission-` kinds
 * are Conductor's teams, shown only while what it said is live.
 */
export const MOVING_KINDS = [
  'mission-running',
  'agent-working',
  'ci-running',
  'ready-to-merge',
  'in-review',
  'draft',
  'branch',
  'mission-held',
] as const;
export type MovingKind = (typeof MOVING_KINDS)[number];

/** Work in flight, or work that is waiting on someone other than the user. */
export interface MovingItem {
  id: string;
  kind: MovingKind;
  repo: string;
  title: string;
  /** One line on where it stands, such as "Step 4 of 7". */
  detail: string;
  since: IsoDateTime;
  /** How far along a running job is, from 0 to 1, when that is known. */
  progress: number | null;
  url: string | null;
  /**
   * Where the team at work on it is shown on the Agents page, for a mission; null for anything else.
   * A row with a team draws no progress bar, so its detail must say how far along it is in words.
   */
  team: string | null;
}

/**
 * The kinds of finished work that count as done. A `mission` is a team of
 * Conductor's whose result was merged or is ready to review.
 */
export const DONE_KINDS = [
  'merged',
  'reviewed',
  'resolved',
  'released',
  'closed',
  'mission',
] as const;
export type DoneKind = (typeof DONE_KINDS)[number];

/** Something finished this week. It stays visible until the week ends. */
export interface DoneItem {
  id: string;
  kind: DoneKind;
  repo: string;
  title: string;
  at: IsoDateTime;
  url: string | null;
}

/**
 * The state of one repository's tile: its most urgent need, else whether it
 * is set aside, else whether anything moves. A project set aside comes last.
 */
export const FLEET_STATES = ['now', 'soon', 'later', 'moving', 'quiet', 'asleep', 'aside'] as const;
export type FleetState = (typeof FLEET_STATES)[number];

/** One repository in the fleet strip. */
export interface FleetTile {
  /** The repository's id, or a local clone's key. */
  repo: string;
  /** The short name shown on the tile. */
  name: string;
  state: FleetState;
  /** How many things need the user here. */
  needs: number;
  /** How many things are moving here. */
  moving: number;
  /** How many agents of Conductor's teams are live here, while what it said is live. */
  agents: number;
  isPrivate: boolean;
  /** Why and until when the user set it aside, or null when they did not. */
  aside: Pick<ProjectAside, 'reason' | 'until'> | null;
}

/** One day of the week's picture: commits, and how many things were done of each kind. */
export interface WeekDay extends Record<DoneKind, number> {
  /** The day on the user's calendar, as `YYYY-MM-DD`. */
  day: string;
  commits: number;
}

/** The overview page: every item, in exactly one of the three states of work. */
export interface Overview {
  /** Ranked, most urgent first. */
  needs: readonly NeedItem[];
  moving: readonly MovingItem[];
  /** Newest first. */
  done: readonly DoneItem[];
  /** One tile per repository, most urgent first. */
  fleet: readonly FleetTile[];
  /** This week, Monday first. */
  week: readonly WeekDay[];
  /** How many things are snoozed or dismissed, and so not listed. */
  hidden: number;
  /** The projects set aside, whose needs are not listed. */
  aside: readonly ProjectAside[];
}

/** How many things need the user at each level of urgency. */
export function countByUrgency(
  needs: readonly Pick<NeedItem, 'urgency'>[],
): Record<Urgency, number> {
  const counts: Record<Urgency, number> = { now: 0, soon: 0, later: 0 };
  for (const need of needs) counts[need.urgency] += 1;
  return counts;
}

/** Something that needs the user and that they put away for now, or for good. */
export interface HandledNeed {
  need: NeedItem;
  state: 'snoozed' | 'dismissed';
  /** For a snooze: when it ends. */
  until: IsoDateTime | null;
}

/** `GET /api/v1/needs`: what needs the user, and what they put away. */
export interface NeedsList {
  /** Ranked, most urgent first. */
  needs: readonly NeedItem[];
  hidden: readonly HandledNeed[];
  /** The projects set aside, whose needs are not listed, nor counted among the hidden ones. */
  aside: readonly ProjectAside[];
}
