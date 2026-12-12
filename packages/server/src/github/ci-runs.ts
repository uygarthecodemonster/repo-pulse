import type { DatabaseSync } from 'node:sqlite';
import type { CheckState, CiRun } from '@repo-pulse/shared';
import { text, type Row } from '../db/rows.js';

/** The REST path of a repository's newest workflow runs. GraphQL does not offer them. */
export function runsPath(repo: string): string {
  return `/repos/${repo}/actions/runs?per_page=30`;
}

/** A workflow run as GitHub's REST API returns it. Only the fields that are read are listed. */
export interface RunNode {
  id: number;
  name?: string | null;
  head_branch?: string | null;
  event?: string;
  status?: string | null;
  conclusion?: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string | null;
  actor?: { login: string } | null;
}

export interface RunsResponse {
  workflow_runs?: RunNode[];
}

/** How a finished run counts. Skipped, cancelled and neutral runs say nothing about the code. */
const CONCLUSIONS: Record<string, CheckState> = {
  success: 'passing',
  failure: 'failing',
  timed_out: 'failing',
  startup_failure: 'failing',
  action_required: 'failing',
};

export function mapRun(node: RunNode, repo: string): CiRun {
  const ended = node.status === 'completed';
  const startedAt = new Date(node.run_started_at ?? node.created_at);
  const updatedAt = new Date(node.updated_at);
  return {
    id: node.id,
    repo: repo.toLowerCase(),
    workflow: node.name ?? 'Workflow',
    branch: node.head_branch ?? null,
    event: node.event ?? 'unknown',
    state: ended ? (CONCLUSIONS[node.conclusion ?? ''] ?? 'none') : 'running',
    conclusion: ended ? (node.conclusion ?? null) : null,
    url: node.html_url,
    actor: node.actor?.login ?? null,
    startedAt: startedAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    durationSeconds: ended
      ? Math.max(0, Math.round((updatedAt.getTime() - startedAt.getTime()) / 1000))
      : null,
  };
}

/** How many runs are kept for each repository: enough for a trend, and bounded. */
export const RUNS_KEPT = 100;

/** Stores runs, replacing the ones already there, and keeps the newest {@link RUNS_KEPT} of each repository. */
export function saveRuns(db: DatabaseSync, runs: readonly CiRun[]): void {
  const save = db.prepare(
    'INSERT OR REPLACE INTO ci_runs (id, repo, state, started_at, data) VALUES (?, ?, ?, ?, ?)',
  );
  const prune = db.prepare(
    `DELETE FROM ci_runs WHERE repo = ? AND id NOT IN (
       SELECT id FROM ci_runs WHERE repo = ? ORDER BY started_at DESC, id DESC LIMIT ?
     )`,
  );
  for (const run of runs) save.run(run.id, run.repo, run.state, run.startedAt, JSON.stringify(run));
  for (const repo of new Set(runs.map((run) => run.repo))) prune.run(repo, repo, RUNS_KEPT);
}

/** The cached runs, newest first, of one repository or of all of them. */
export function listRuns(db: DatabaseSync, repo: string | null = null): CiRun[] {
  return db
    .prepare(
      `SELECT data FROM ci_runs WHERE (? IS NULL OR repo = ?) ORDER BY started_at DESC, id DESC`,
    )
    .all(repo, repo)
    .map((row: Row) => JSON.parse(text(row, 'data') ?? 'null') as CiRun);
}

/** Forgets the runs of repositories that are not in the given list. */
export function removeRunsExcept(db: DatabaseSync, repos: readonly string[]): void {
  const keep = new Set(repos);
  const cached = db.prepare('SELECT DISTINCT repo FROM ci_runs').all();
  const remove = db.prepare('DELETE FROM ci_runs WHERE repo = ?');
  for (const row of cached) {
    const repo = text(row, 'repo');
    if (repo !== null && !keep.has(repo)) remove.run(repo);
  }
}
