import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { isQuery } from './client.js';
import {
  latestCommits,
  listCommits,
  listCommitTimes,
  removeCommitsBefore,
  saveCommits,
} from './commit-store.js';
import { fakeGitHub, NotFound, type GraphqlCall } from './github.test-support.js';
import { COMMITS_QUERY, syncCommits, VIEWER_ID_QUERY } from './sync-commits.js';

const SINCE = new Date('2025-03-09T00:00:00.000Z');
const node = (
  oid: string,
  committedDate = '2026-03-01T10:00:00Z',
  committer: unknown = { user: { id: 'U_synthetic' } },
) => ({
  oid,
  committedDate,
  additions: 10,
  deletions: 4,
  committer,
});
const history = (nodes: unknown[], endCursor: string | null = null) => ({
  repository: {
    defaultBranchRef: {
      target: { history: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes } },
    },
  },
});
const answering = (perRepo: (call: GraphqlCall) => unknown) => (call: GraphqlCall) =>
  call.query.includes('ViewerId') ? { viewer: { id: 'U_synthetic' } } : perRepo(call);

describe('the commit queries', () => {
  it('are queries, and ask for no message and no file', () => {
    expect(isQuery(VIEWER_ID_QUERY)).toBe(true);
    expect(isQuery(COMMITS_QUERY)).toBe(true);
    expect(COMMITS_QUERY).not.toMatch(/message|path|tree/i);
  });
});

describe('the store of commits', () => {
  it('stores each commit once, and lists them oldest first', () => {
    const db = openDatabase(':memory:');
    const commit = (oid: string, at: string, repo = 'a/one') => ({
      repo,
      oid,
      at,
      additions: 1,
      deletions: 2,
    });
    const first = [
      commit('b', '2026-03-02T00:00:00.000Z'),
      commit('a', '2026-03-01T00:00:00.000Z'),
    ];
    expect(saveCommits(db, first)).toBe(2);
    expect(saveCommits(db, [...first, commit('a', '2026-03-03T00:00:00.000Z', 'a/two')])).toBe(1);

    expect(listCommits(db, SINCE).map((c) => `${c.repo}:${c.oid}`)).toEqual([
      'a/one:a',
      'a/one:b',
      'a/two:a',
    ]);
    expect(listCommits(db, SINCE, 'a/two')).toEqual([
      commit('a', '2026-03-03T00:00:00.000Z', 'a/two'),
    ]);
    expect(listCommits(db, new Date('2026-03-02T00:00:00.000Z'))).toHaveLength(2);

    removeCommitsBefore(db, new Date('2026-03-02T00:00:00.000Z'));
    expect(listCommits(db, SINCE)).toHaveLength(2);
  });
});

describe('syncCommits', () => {
  it('asks nothing when there are no repositories', async () => {
    const { github, calls } = fakeGitHub(() => ({}));
    expect(await syncCommits(openDatabase(':memory:'), github, [], SINCE)).toEqual({
      checked: 0,
      added: 0,
      changed: [],
    });
    expect(calls).toHaveLength(0);
  });

  it('fetches the user’s commits page by page and stores them', async () => {
    const db = openDatabase(':memory:');
    const { github, calls } = fakeGitHub(
      answering((call) =>
        call.variables['name'] === 'quiet'
          ? history([])
          : call.variables['cursor'] === null
            ? history([node('c1'), null], 'next')
            : history([node('c2', '2026-03-02T10:00:00Z')]),
      ),
    );

    expect(await syncCommits(db, github, ['a/busy', 'a/quiet'], SINCE)).toEqual({
      checked: 2,
      added: 2,
      changed: ['a/busy'],
    });
    expect(calls[1]?.variables).toEqual({
      owner: 'a',
      name: 'busy',
      author: 'U_synthetic',
      since: '2025-03-09T00:00:00.000Z',
      cursor: null,
    });
    expect(listCommits(db, SINCE)).toEqual([
      { repo: 'a/busy', oid: 'c1', at: '2026-03-01T10:00:00.000Z', additions: 10, deletions: 4 },
      { repo: 'a/busy', oid: 'c2', at: '2026-03-02T10:00:00.000Z', additions: 10, deletions: 4 },
    ]);
  });

  it('keeps whether the user also committed each commit, not who did', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(
      answering((call) =>
        call.variables['name'] === 'merged'
          ? history([
              node('own', '2026-03-01T10:00:00Z'),
              // Their pull request, squash merged by someone else on GitHub's website.
              node('squash', '2026-03-05T10:00:00Z', { user: { id: 'U_web_flow' } }),
              // Committed with an address that is no GitHub account's.
              node('unknown', '2026-03-06T10:00:00Z', { user: null }),
            ])
          : history([node('none', '2026-03-02T10:00:00Z', null)]),
      ),
    );
    await syncCommits(db, github, ['a/merged', 'a/odd'], SINCE);
    expect(latestCommits(db).sort((a, b) => a.repo.localeCompare(b.repo, 'en'))).toEqual([
      {
        repo: 'a/merged',
        at: '2026-03-06T10:00:00.000Z',
        selfCommittedAt: '2026-03-01T10:00:00.000Z',
      },
      { repo: 'a/odd', at: '2026-03-02T10:00:00.000Z', selfCommittedAt: null },
    ]);
    expect(JSON.stringify(db.prepare('SELECT * FROM commits').all())).not.toMatch(/U_/);
  });

  it('asks only for what is new the next time, with a day of overlap', async () => {
    const db = openDatabase(':memory:');
    const first = fakeGitHub(answering(() => history([node('c1')])));
    await syncCommits(
      db,
      first.github,
      ['a/busy'],
      SINCE,
      () => new Date('2026-03-09T10:00:00.000Z'),
    );

    const second = fakeGitHub(answering(() => history([node('c1'), node('c2')])));
    const result = await syncCommits(
      db,
      second.github,
      ['a/busy'],
      SINCE,
      () => new Date('2026-03-09T11:00:00.000Z'),
    );
    expect(second.calls[1]?.variables['since']).toBe('2026-03-08T10:00:00.000Z');
    expect(result).toMatchObject({ added: 1, changed: ['a/busy'] });
  });

  it('skips an empty or unreadable repository and reads the others', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(
      answering((call) => {
        if (call.variables['name'] === 'gone') throw new NotFound();
        if (call.variables['name'] === 'empty') return { repository: { defaultBranchRef: null } };
        if (call.variables['name'] === 'tag')
          return { repository: { defaultBranchRef: { target: {} } } };
        return history([node('c1')]);
      }),
    );
    const result = await syncCommits(db, github, ['a/gone', 'a/empty', 'a/tag', 'a/fine'], SINCE);
    expect(result).toEqual({ checked: 4, added: 1, changed: ['a/fine'] });
  });

  it('forgets commits from before the window', async () => {
    const db = openDatabase(':memory:');
    saveCommits(db, [
      { repo: 'a/one', oid: 'old', at: '2024-01-01T00:00:00.000Z', additions: 1, deletions: 1 },
    ]);
    await syncCommits(db, fakeGitHub(answering(() => history([]))).github, ['a/one'], SINCE);
    expect(listCommits(db, new Date(0))).toEqual([]);
  });

  it('stops when GitHub itself fails', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(
      answering(() => {
        throw new Error('down');
      }),
    );
    await expect(syncCommits(db, github, ['a/one'], SINCE)).rejects.toMatchObject({
      failure: 'server',
    });
  });
});

describe('listCommitTimes', () => {
  it('gives when each commit since a time was made, and nothing else', () => {
    const db = openDatabase(':memory:');
    const commit = (oid: string, at: string) => ({
      repo: 'rowan-vale/atlas-cli',
      oid,
      at,
      additions: 1,
      deletions: 0,
    });
    saveCommits(db, [
      commit('a', '2026-03-01T10:00:00Z'),
      commit('b', '2026-03-05T10:00:00Z'),
      commit('c', '2026-03-09T10:00:00Z'),
    ]);
    expect(listCommitTimes(db, new Date('2026-03-05T00:00:00Z')).sort()).toEqual([
      '2026-03-05T10:00:00Z',
      '2026-03-09T10:00:00Z',
    ]);
    expect(listCommitTimes(db, new Date('2027-01-01T00:00:00Z'))).toEqual([]);
  });
});
