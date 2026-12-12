import type { DatabaseSync } from 'node:sqlite';
import type { Issue, PullRequest, WorkItemState } from '@repo-pulse/shared';
import { text, type Row } from '../db/rows.js';

export type WorkItem = { kind: 'pr'; item: PullRequest } | { kind: 'issue'; item: Issue };

/** Stores pull requests and issues, replacing the ones that are already there. */
export function saveWork(db: DatabaseSync, items: readonly WorkItem[]): void {
  const save = db.prepare(
    `INSERT OR REPLACE INTO work_items (id, kind, repo, number, state, updated_at, closed_at, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const { kind, item } of items) {
    save.run(
      item.id,
      kind,
      item.repo,
      item.number,
      item.state,
      item.updatedAt,
      item.closedAt,
      JSON.stringify(item),
    );
  }
}

export interface WorkFilter {
  state?: WorkItemState;
  repo?: string;
}

/** The cached pull requests, most recently updated first. */
export function listPullRequests(db: DatabaseSync, filter: WorkFilter = {}): PullRequest[] {
  return list(db, 'pr', filter) as PullRequest[];
}

/** The cached issues, most recently updated first. */
export function listIssues(db: DatabaseSync, filter: WorkFilter = {}): Issue[] {
  return list(db, 'issue', filter) as Issue[];
}

function list(db: DatabaseSync, kind: WorkItem['kind'], { state, repo }: WorkFilter): unknown[] {
  return db
    .prepare(
      `SELECT data FROM work_items
       WHERE kind = ? AND (? IS NULL OR state = ?) AND (? IS NULL OR repo = ?)
       ORDER BY updated_at DESC, id`,
    )
    .all(kind, state ?? null, state ?? null, repo ?? null, repo ?? null)
    .map((row: Row) => JSON.parse(text(row, 'data') ?? 'null') as unknown);
}

/** Forgets the given pull requests and issues. */
export function removeWork(db: DatabaseSync, ids: readonly string[]): void {
  const remove = db.prepare('DELETE FROM work_items WHERE id = ?');
  for (const id of ids) remove.run(id);
}

/** Forgets what was merged or closed before the given time. Returns how many were dropped. */
export function removeWorkClosedBefore(db: DatabaseSync, before: Date): number {
  const result = db
    .prepare(`DELETE FROM work_items WHERE state != 'open' AND closed_at < ?`)
    .run(before.toISOString());
  return Number(result.changes);
}
