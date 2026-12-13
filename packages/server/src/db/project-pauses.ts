import type { DatabaseSync } from 'node:sqlite';
import type { IsoDateTime } from '@repo-pulse/shared';
import { flag, text, type Row } from './rows.js';

/** A project the user set aside, as it is kept. */
export interface ProjectPause {
  repo: string;
  reason: string;
  /** The last day of the break on the user's calendar, as `YYYY-MM-DD`. */
  until: string;
  endsOnActivity: boolean;
  /** When the user set it aside: work on the project after this ends the break early. */
  since: IsoDateTime;
}

/** Sets a project aside, in place of a break it was already on. */
export function setPause(db: DatabaseSync, pause: Omit<ProjectPause, 'since'>, now: Date): void {
  db.prepare(
    `INSERT OR REPLACE INTO project_pauses (repo, reason, until, ends_on_activity, since)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(pause.repo, pause.reason, pause.until, pause.endsOnActivity ? 1 : 0, now.toISOString());
}

/** Ends a project's break. Returns false when it was not on one. */
export function clearPause(db: DatabaseSync, repo: string): boolean {
  return Number(db.prepare('DELETE FROM project_pauses WHERE repo = ?').run(repo).changes) > 0;
}

/** Every break that is kept, whether or not it still holds, by project. */
export function listPauses(db: DatabaseSync): ProjectPause[] {
  return db
    .prepare('SELECT * FROM project_pauses ORDER BY repo')
    .all()
    .map((row: Row) => ({
      repo: text(row, 'repo') ?? '',
      reason: text(row, 'reason') ?? '',
      until: text(row, 'until') ?? '',
      endsOnActivity: flag(row, 'ends_on_activity'),
      since: text(row, 'since') ?? '',
    }));
}
