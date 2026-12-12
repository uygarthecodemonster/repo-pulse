import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listRuns, mapRun, removeRunsExcept, RUNS_KEPT, runsPath, saveRuns } from './ci-runs.js';
import { runNode } from './ci.test-support.js';

describe('runsPath', () => {
  it('asks for the newest runs of one repository', () => {
    expect(runsPath('rowan-vale/atlas-cli')).toBe(
      '/repos/rowan-vale/atlas-cli/actions/runs?per_page=30',
    );
  });
});

describe('mapRun', () => {
  it('maps a run that passed, with how long it took', () => {
    expect(mapRun(runNode(), 'Rowan-Vale/Atlas-CLI')).toEqual({
      id: 9001,
      repo: 'rowan-vale/atlas-cli',
      workflow: 'CI',
      branch: 'main',
      event: 'push',
      state: 'passing',
      conclusion: 'success',
      url: 'https://github.com/rowan-vale/atlas-cli/actions/runs/9001',
      actor: 'rowan-vale',
      startedAt: '2026-03-09T09:00:10.000Z',
      updatedAt: '2026-03-09T09:04:30.000Z',
      durationSeconds: 260,
    });
  });

  it('maps every way a run can end', () => {
    const state = (conclusion: string | null) => mapRun(runNode({ conclusion }), 'a/b').state;
    expect(state('failure')).toBe('failing');
    expect(state('timed_out')).toBe('failing');
    expect(state('startup_failure')).toBe('failing');
    expect(state('action_required')).toBe('failing');
    expect(state('cancelled')).toBe('none');
    expect(state('skipped')).toBe('none');
    expect(state(null)).toBe('none');
  });

  it('maps a run that has not ended as running, with no duration', () => {
    for (const status of ['queued', 'in_progress', 'waiting', 'pending', null]) {
      const run = mapRun(runNode({ status, conclusion: null }), 'a/b');
      expect(run).toMatchObject({ state: 'running', conclusion: null, durationSeconds: null });
    }
  });

  it('fills in what GitHub leaves out', () => {
    const bare = {
      id: 1,
      status: 'completed',
      conclusion: 'success',
      html_url: 'https://github.com/a/b/actions/runs/1',
      created_at: '2026-03-09T09:00:00Z',
      updated_at: '2026-03-09T09:04:30Z',
    };
    expect(mapRun(bare, 'a/b')).toMatchObject({
      workflow: 'Workflow',
      branch: null,
      event: 'unknown',
      actor: null,
      startedAt: '2026-03-09T09:00:00.000Z',
      durationSeconds: 270,
    });
  });
});

describe('the store of runs', () => {
  const run = (id: number, repo = 'a/b', minute = id) =>
    mapRun(
      runNode({ id, run_started_at: new Date(Date.UTC(2026, 2, 1, 0, minute)).toISOString() }),
      repo,
    );

  it('returns runs newest first, of one repository or of all', () => {
    const db = openDatabase(':memory:');
    saveRuns(db, [run(1), run(3), run(2), run(4, 'c/d')]);
    expect(listRuns(db, 'a/b').map((r) => r.id)).toEqual([3, 2, 1]);
    expect(listRuns(db).map((r) => r.id)).toEqual([4, 3, 2, 1]);
  });

  it('replaces a run that is already there', () => {
    const db = openDatabase(':memory:');
    saveRuns(db, [mapRun(runNode({ status: 'in_progress', conclusion: null }), 'a/b')]);
    saveRuns(db, [mapRun(runNode({ conclusion: 'failure' }), 'a/b')]);
    expect(listRuns(db).map((r) => r.state)).toEqual(['failing']);
  });

  it('keeps only the newest runs of each repository', () => {
    const db = openDatabase(':memory:');
    saveRuns(
      db,
      Array.from({ length: RUNS_KEPT + 5 }, (_, index) => run(index + 1)),
    );
    saveRuns(db, [run(1, 'c/d')]);
    const kept = listRuns(db, 'a/b');
    expect(kept).toHaveLength(RUNS_KEPT);
    expect(kept.at(-1)?.id).toBe(6);
    expect(listRuns(db, 'c/d')).toHaveLength(1);
  });

  it('forgets the runs of repositories that are gone', () => {
    const db = openDatabase(':memory:');
    saveRuns(db, [run(1), run(2, 'c/d')]);
    removeRunsExcept(db, ['c/d']);
    expect(listRuns(db).map((r) => r.repo)).toEqual(['c/d']);
  });
});
