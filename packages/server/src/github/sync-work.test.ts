import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { fakeGitHub, type GraphqlCall } from './github.test-support.js';
import { syncEndedWork, syncOpenWork } from './sync-work.js';
import type { WorkNode } from './work-query.js';
import { listIssues, listPullRequests } from './work-store.js';
import { issueNode, prNode } from './work.test-support.js';

const page = (nodes: WorkNode[], endCursor: string | null = null) => ({
  search: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes },
});

/** Answers each search from the first entry whose key is part of the search text. */
function github(searches: Record<string, WorkNode[]>, nodes: WorkNode[] = []) {
  return fakeGitHub((call: GraphqlCall) => {
    if (call.query.includes('WorkNodes')) return { nodes };
    const q = call.variables['q'] as string;
    const key = Object.keys(searches).find((part) => q.includes(part));
    return page(key === undefined ? [] : (searches[key] ?? []));
  });
}

describe('syncOpenWork', () => {
  it('runs every search and records how each item involves the user', async () => {
    const db = openDatabase(':memory:');
    const mine = prNode({ id: 'mine', author: { login: 'rowan-vale' } });
    const { github: client, calls } = github({
      'review-requested:@me': [prNode({ id: 'review' }), { __typename: 'Discussion' }, null],
      'is:pr author:@me': [mine],
      'assignee:@me': [mine, issueNode({ id: 'issue' })],
      'mentions:@me': [issueNode({ id: 'issue' })],
    });

    const result = await syncOpenWork(db, client);
    expect(result).toEqual({ found: 3, changed: ['issue', 'mine', 'review'], removed: [] });
    expect(calls).toHaveLength(6);

    const involvement = Object.fromEntries(
      [...listPullRequests(db), ...listIssues(db)].map((item) => [
        item.id,
        Object.entries(item.involvement)
          .filter(([, yes]) => yes)
          .map(([name]) => name),
      ]),
    );
    expect(involvement).toEqual({
      review: ['reviewRequested'],
      mine: ['mine', 'assigned'],
      issue: ['assigned', 'mentioned'],
    });
  });

  it('follows the pages of a search', async () => {
    const db = openDatabase(':memory:');
    const { github: client } = fakeGitHub((call) => {
      const q = call.variables['q'] as string;
      if (!q.includes('review-requested')) return page([]);
      return call.variables['cursor'] === null
        ? page([prNode({ id: 'one' })], 'next')
        : page([prNode({ id: 'two' })]);
    });
    expect((await syncOpenWork(db, client)).found).toBe(2);
  });

  it('reports only what changed', async () => {
    const db = openDatabase(':memory:');
    const first = { 'review-requested:@me': [prNode({ id: 'a' }), prNode({ id: 'b' })] };
    await syncOpenWork(db, github(first).github);

    const later = () => new Date('2030-01-01T00:00:00.000Z');
    const second = {
      'review-requested:@me': [prNode({ id: 'a' }), prNode({ id: 'b', title: 'Renamed' })],
    };
    expect(await syncOpenWork(db, github(second).github, later)).toMatchObject({ changed: ['b'] });
  });

  it('keeps an item that was merged, and drops one that no longer involves the user', async () => {
    const db = openDatabase(':memory:');
    const open = ['merged', 'unassigned', 'deleted', 'stays'].map((id) => prNode({ id }));
    await syncOpenWork(db, github({ 'is:pr author:@me': open }).github);

    const { github: client, calls } = github({ 'is:pr author:@me': [prNode({ id: 'stays' })] }, [
      prNode({ id: 'merged', state: 'MERGED', mergedAt: '2026-03-09T09:00:00Z' }),
      prNode({ id: 'unassigned' }),
      null,
      { __typename: 'Discussion' },
    ]);
    const result = await syncOpenWork(db, client);

    expect(result).toEqual({ found: 2, changed: ['merged'], removed: ['deleted', 'unassigned'] });
    expect(calls.at(-1)?.variables['ids']).toEqual(['deleted', 'merged', 'unassigned'].sort());
    expect(listPullRequests(db).map((pr) => [pr.id, pr.state, pr.involvement.mine])).toEqual([
      ['merged', 'merged', true],
      ['stays', 'open', true],
    ]);
  });

  it('does not ask again about an item it already knows has ended', async () => {
    const db = openDatabase(':memory:');
    await syncOpenWork(db, github({ 'is:pr author:@me': [prNode({ id: 'a' })] }).github);
    const ended = [prNode({ id: 'a', state: 'CLOSED', closedAt: '2026-03-09T09:00:00Z' })];
    await syncOpenWork(db, github({}, ended).github);

    const { github: client, calls } = github({});
    expect(await syncOpenWork(db, client)).toEqual({ found: 0, changed: [], removed: [] });
    expect(calls.some((call) => call.query.includes('WorkNodes'))).toBe(false);
    expect(listPullRequests(db)).toHaveLength(1);
  });

  it('writes nothing when a request fails', async () => {
    const db = openDatabase(':memory:');
    await syncOpenWork(db, github({ 'is:pr author:@me': [prNode({ id: 'a' })] }).github);
    const failing = fakeGitHub((call) => {
      if ((call.variables['q'] as string).includes('mentions')) throw new Error('down');
      return page([prNode({ id: 'b' })]);
    });
    await expect(syncOpenWork(db, failing.github)).rejects.toMatchObject({ failure: 'server' });
    expect(listPullRequests(db).map((pr) => pr.id)).toEqual(['a']);
  });
});

describe('syncEndedWork', () => {
  const since = new Date('2026-01-01T12:00:00.000Z');

  it('searches from the given day and stores what ended', async () => {
    const db = openDatabase(':memory:');
    const merged = prNode({ id: 'merged', state: 'MERGED', mergedAt: '2026-03-08T09:00:00Z' });
    const reviewed = prNode({ id: 'reviewed', state: 'MERGED', mergedAt: '2026-03-07T09:00:00Z' });
    const closed = issueNode({ id: 'closed', state: 'CLOSED', closedAt: '2026-03-06T09:00:00Z' });
    const { github: client, calls } = github({
      'is:merged author:@me': [merged],
      'reviewed-by:@me': [reviewed],
      'is:issue is:closed assignee:@me': [closed],
    });

    expect(await syncEndedWork(db, client, since)).toMatchObject({ found: 3 });
    expect(calls).toHaveLength(5);
    for (const call of calls) expect(call.variables['q']).toContain('>=2026-01-01');
    expect(
      listPullRequests(db).map((pr) => [pr.id, pr.involvement.mine, pr.involvement.reviewed]),
    ).toEqual([
      ['merged', true, false],
      ['reviewed', false, true],
    ]);
    expect(listIssues(db, { state: 'closed' })).toHaveLength(1);
  });

  it('keeps how an item involved the user while it was open', async () => {
    const db = openDatabase(':memory:');
    await syncOpenWork(db, github({ 'review-requested:@me': [prNode({ id: 'a' })] }).github);
    const ended = prNode({ id: 'a', state: 'MERGED', mergedAt: '2026-03-08T09:00:00Z' });
    await syncEndedWork(db, github({ 'reviewed-by:@me': [ended] }).github, since);
    expect(listPullRequests(db)[0]?.involvement).toMatchObject({
      reviewRequested: true,
      reviewed: true,
    });
  });

  it('forgets what ended before the given day', async () => {
    const db = openDatabase(':memory:');
    const old = prNode({ id: 'old', state: 'MERGED', mergedAt: '2025-12-01T09:00:00Z' });
    await syncEndedWork(
      db,
      github({ 'is:merged author:@me': [old] }).github,
      new Date('2025-11-01T00:00:00Z'),
    );
    expect(listPullRequests(db)).toHaveLength(1);
    await syncEndedWork(db, github({}).github, since);
    expect(listPullRequests(db)).toEqual([]);
  });
});
