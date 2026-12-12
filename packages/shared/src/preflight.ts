import type { IsoDateTime } from './time.js';

/** How serious preflight takes a finding to be. Only an error blocks a commit. */
export const FINDING_SEVERITIES = ['error', 'warning', 'info'] as const;
export type FindingSeverity = (typeof FINDING_SEVERITIES)[number];

/**
 * One problem preflight found in uncommitted work. The line it found is
 * never part of it: a secret is named by its kind, its file and its line.
 */
export interface Finding {
  /** The rule's id, such as `PF001`. */
  rule: string;
  /** The rule's name, such as `secret-token`, when the report gives one. */
  name: string | null;
  severity: FindingSeverity;
  /** The file, relative to the clone, with forward slashes. */
  path: string;
  /** The line in the file as it is now, or null for a finding about the whole file. */
  line: number | null;
  message: string;
  /** What to do about it, when the rule says. */
  fix: string | null;
  /** True for a credential that would block a commit. */
  secret: boolean;
}

/** What preflight found in one clone, and when it looked. */
export interface CloneFindings {
  /** The folder of the clone. */
  clone: string;
  /** The id its items are filed under: its repository, or its folder when it has none. */
  repo: string;
  checkedAt: IsoDateTime;
  /** False when preflight could not check this clone. */
  ok: boolean;
  findings: Finding[];
}

/**
 * Whether preflight can be used:
 * - `ready`: it was found and answers
 * - `not-installed`: no such program
 * - `off`: turned off in the configuration
 * - `unknown`: not looked for yet
 */
export const PREFLIGHT_STATES = ['ready', 'not-installed', 'off', 'unknown'] as const;
export type PreflightState = (typeof PREFLIGHT_STATES)[number];

/** `GET /api/v1/preflight`: whether preflight is there, and everything it found. */
export interface Preflight {
  state: PreflightState;
  /** The version it reports, when it is there. */
  version: string | null;
  clones: CloneFindings[];
}
