import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listRuns } from './ci-runs.js';
import { runNode } from './ci.test-support.js';
import { fakeGitHub, type RestCall } from './github.test-support.js';
import { syncCiRuns } from './sync-ci.js';

const noGraphql = () => {
  throw new Error('no GraphQL request is expected');
};
const runs = (nodes: unknown[], etag?: string) =>
  Response.json(
    { total_count: nodes.length, workflow_runs: nodes },
    etag ? { headers: { etag } } : {},
  );

describe('syncCiRuns', () => {
  it('fetches the runs of each repository and stores them', async () => {
    const db = openDatabase(':memory:');
    const { github, restCalls } = fakeGitHub(noGraphql, (call) =>
      call.path.includes('/a/one/')
        ? runs([runNode({ id: 1 }), runNode({ id: 2, conclusion: 'failure' })], 'W/"1"')
        : runs([]),
    );

    expect(await syncCiRuns(db, github, ['a/one', 'a/two'])).toEqual({
      checked: 2,
      changed: ['a/one'],
      unreadable: [],
    });
    expect(restCalls.map((call) => call.path)).toEqual([
      '/repos/a/one/actions/runs?per_page=30',
      '/repos/a/two/actions/runs?per_page=30',
    ]);
    expect(listRuns(db, 'a/one').map((run) => [run.id, run.state])).toEqual([
      [2, 'failing'],
      [1, 'passing'],
    ]);
  });

  it('sends the ETag from last time, and does nothing when nothing changed', async () => {
    const db = openDatabase(':memory:');
    const answer = (call: RestCall) =>
      call.etag === 'W/"1"' ? new Response(null, { status: 304 }) : runs([runNode()], 'W/"1"');

    await syncCiRuns(db, fakeGitHub(noGraphql, answer).github, ['a/one']);
    const second = fakeGitHub(noGraphql, answer);
    expect(await syncCiRuns(db, second.github, ['a/one'])).toEqual({
      checked: 1,
      changed: [],
      unreadable: [],
    });
    expect(second.restCalls[0]?.etag).toBe('W/"1"');
    expect(listRuns(db)).toHaveLength(1);
  });

  it('reports a change only when a run really differs', async () => {
    const db = openDatabase(':memory:');
    const running = runNode({ status: 'in_progress', conclusion: null });
    await syncCiRuns(db, fakeGitHub(noGraphql, () => runs([running])).github, ['a/one']);
    const same = await syncCiRuns(db, fakeGitHub(noGraphql, () => runs([running])).github, [
      'a/one',
    ]);
    expect(same.changed).toEqual([]);
    const ended = await syncCiRuns(db, fakeGitHub(noGraphql, () => runs([runNode()])).github, [
      'a/one',
    ]);
    expect(ended.changed).toEqual(['a/one']);
  });

  it('skips a repository whose runs cannot be read, and reads the others', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(noGraphql, (call) =>
      call.path.includes('/a/locked/') ? new Response(null, { status: 404 }) : runs([runNode()]),
    );
    const result = await syncCiRuns(db, github, ['a/locked', 'a/one']);
    expect(result).toEqual({ checked: 2, changed: ['a/one'], unreadable: ['a/locked'] });
  });

  it('accepts an answer with no list of runs', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(noGraphql, () => Response.json({}));
    expect(await syncCiRuns(db, github, ['a/one'])).toMatchObject({ changed: [] });
  });

  it('stops at the first failure that is not about one repository', async () => {
    const db = openDatabase(':memory:');
    const { github, restCalls } = fakeGitHub(noGraphql, () => new Response(null, { status: 500 }));
    await expect(syncCiRuns(db, github, ['a/one', 'a/two'])).rejects.toMatchObject({
      failure: 'server',
    });
    expect(restCalls).toHaveLength(1);
  });
});
