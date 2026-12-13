import type { NeedKind } from './overview.js';

/*
 * Setting a project aside: the user's own choice to leave a project alone
 * for a while, with the reason and the day the break ends. It is kept on
 * this machine only, and the reason is the user's own words, so it is
 * shown on the page and nowhere else: never in Telegram, never to an agent.
 */

/** The longest a reason may be, in characters. */
export const ASIDE_REASON_MAX = 200;

/** How far ahead a break may end, in days. */
export const ASIDE_DAYS_MAX = 366;

/**
 * The needs a project set aside still shows. Each is something live that
 * waits for the user, or a secret, and a break is never a reason to let
 * one of those wait: an agent or a team of Conductor's that asks, a team
 * held at its budget, a secret about to be committed.
 */
export const KEPT_WHEN_ASIDE: readonly NeedKind[] = [
  'secret',
  'agent-waiting',
  'mission-waiting',
  'mission-capped',
];

/** A project set aside, as the put-away area of the needs lists it. */
export interface ProjectAside {
  /** The project's id: a repository's `owner/name`, or `local:` and a folder. */
  repo: string;
  /** Its short name, as its tile shows it. */
  name: string;
  /** Why, in the user's words. */
  reason: string;
  /** The last day of the break on the user's calendar, as `YYYY-MM-DD`. */
  until: string;
  /** True when the break ends as soon as the user works on the project again. */
  endsOnActivity: boolean;
}

/** `POST /api/v1/projects/set-aside`. */
export interface SetAsideRequest {
  repo: string;
  reason: string;
  /** `YYYY-MM-DD`, from today to {@link ASIDE_DAYS_MAX} days ahead. */
  until: string;
  endsOnActivity: boolean;
}

/** `POST /api/v1/projects/resume`. */
export interface ResumeRequest {
  repo: string;
}
