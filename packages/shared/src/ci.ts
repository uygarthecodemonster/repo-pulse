import type { CheckState } from './state.js';
import type { IsoDateTime } from './time.js';

/** One run of a GitHub Actions workflow. */
export interface CiRun {
  /** GitHub's id for the run. */
  id: number;
  /** The id of its repository: the lower-cased `owner/name`. */
  repo: string;
  /** The workflow's name, such as "CI". */
  workflow: string;
  branch: string | null;
  /** What started it, such as `push` or `pull_request`. */
  event: string;
  state: CheckState;
  /** GitHub's own word for how it ended, such as `cancelled`, or null while it runs. */
  conclusion: string | null;
  url: string;
  /** Who started it. */
  actor: string | null;
  startedAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** How long it ran, for a run that has ended. */
  durationSeconds: number | null;
}
