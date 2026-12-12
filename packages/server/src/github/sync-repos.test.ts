import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { readSyncState } from '../db/sync-state.js';
import { fakeGitHub, NotFound, type GraphqlCall } from './github.test-support.js';
import { listRepos } from './repo-store.js';
import type { RepoNode } from './repos-query.js';
import { repoNode } from './repos.test-support.js';
import { syncRepos, VIEWER_KEY } from './sync-repos.js';

const node = (nameWithOwner: string, changes: Partial<RepoNode> = {}): RepoNode => {
  const [owner = '', name = ''] = nameWithOwner.split('/');
  return repoNode({
    nameWithOwner,
    name,
    owner: { login: owner, __typename: owner === 'rowan-vale' ? 'User' : 'Organization' },
    ...changes,
  });
};
const page = (nodes: (RepoNode | null)[], endCursor: string | null = null) => ({
  pageInfo: { hasNextPage: endCursor !== null, endCursor },
  nodes,
});
const viewerPages = (pages: Record<string, ReturnType<typeof page>>) => (call: GraphqlCall) => {
  if (!call.query.includes('ViewerRepos')) throw new Error(`unexpected query: ${call.query}`);
  const key = (call.variables['cursor'] as string | null | undefined) ?? 'first';
  return { viewer: { login: 'rowan-vale', repositories: pages[key] } };
};
const options = { include: [], hide: [], showArchived: false };

describe('syncRepos', () => {
  it('follows every page and stores what it finds', async () => {
    const db = openDatabase(':memory:');
    const { github, calls } = fakeGitHub(
      viewerPages({
        first: page([node('rowan-vale/atlas-cli'), null, node('tidewater/harbor-api')], 'c1'),
        c1: page([node('rowan-vale/tinycron')], 'c2'),
        c2: page([node('fernhill-labs/quillmark')]),
      }),
    );

    const result = await syncRepos(db, github, options);
    expect(result).toEqual({
      viewer: 'rowan-vale',
      total: 4,
      changed: [
        'fernhill-labs/quillmark',
        'rowan-vale/atlas-cli',
        'rowan-vale/tinycron',
        'tidewater/harbor-api',
      ],
      removed: 0,
      notFound: [],
    });
    expect(calls.map((call) => call.variables['cursor'])).toEqual([null, 'c1', 'c2']);
    expect(listRepos(db).map((repo) => [repo.id, repo.relation])).toEqual([
      ['fernhill-labs/quillmark', 'organization'],
      ['rowan-vale/atlas-cli', 'owner'],
      ['rowan-vale/tinycron', 'owner'],
      ['tidewater/harbor-api', 'organization'],
    ]);
    expect(readSyncState(db, VIEWER_KEY)).toBe('rowan-vale');
  });

  it('leaves out archived and hidden repositories unless asked', async () => {
    const answer = viewerPages({
      first: page([
        node('rowan-vale/atlas-cli'),
        node('rowan-vale/old-notes', { isArchived: true }),
        node('Rowan-Vale/Secret-Plans'),
      ]),
    });
    const hide = ['rowan-vale/secret-plans'];

    const db = openDatabase(':memory:');
    await syncRepos(db, fakeGitHub(answer).github, { ...options, hide });
    expect(listRepos(db).map((repo) => repo.id)).toEqual(['rowan-vale/atlas-cli']);

    await syncRepos(db, fakeGitHub(answer).github, { ...options, hide, showArchived: true });
    expect(listRepos(db).map((repo) => repo.id)).toEqual([
      'rowan-vale/atlas-cli',
      'rowan-vale/old-notes',
    ]);
  });

  it('reports only what changed, and drops what is gone', async () => {
    const db = openDatabase(':memory:');
    const first = viewerPages({
      first: page([node('rowan-vale/atlas-cli'), node('rowan-vale/tinycron')]),
    });
    await syncRepos(db, fakeGitHub(first).github, options);

    const second = viewerPages({
      first: page([node('rowan-vale/atlas-cli', { stargazerCount: 413 })]),
    });
    const later = () => new Date('2030-01-01T00:00:00.000Z');
    expect(
      await syncRepos(db, fakeGitHub(second).github, { ...options, now: later }),
    ).toMatchObject({
      total: 1,
      changed: ['rowan-vale/atlas-cli'],
      removed: 1,
    });
    expect(await syncRepos(db, fakeGitHub(second).github, options)).toMatchObject({
      changed: [],
      removed: 0,
    });
  });

  it('adds the organisations and repositories the configuration names', async () => {
    const db = openDatabase(':memory:');
    const { github, calls } = fakeGitHub((call) => {
      if (call.query.includes('ViewerRepos'))
        return viewerPages({ first: page([node('rowan-vale/atlas-cli')]) })(call);
      if (call.query.includes('OneRepo')) {
        if (call.variables['name'] === 'missing') throw new NotFound();
        return { viewer: { login: 'rowan-vale' }, repository: node('pixel-forge/pixel-forge') };
      }
      if (call.variables['login'] === 'ghost-org')
        return { viewer: { login: 'rowan-vale' }, organization: null };
      const cursor = call.variables['cursor'];
      return {
        viewer: { login: 'rowan-vale' },
        organization: {
          repositories:
            cursor === null
              ? page([node('fernhill-labs/docs-site')], 'o1')
              : page([node('fernhill-labs/quillmark')]),
        },
      };
    });

    const include = ['pixel-forge/pixel-forge', 'fernhill-labs', 'someone/missing', 'ghost-org'];
    const result = await syncRepos(db, github, { ...options, include });
    expect(result.notFound).toEqual(['someone/missing', 'ghost-org']);
    expect(listRepos(db).map((repo) => repo.id)).toEqual([
      'fernhill-labs/docs-site',
      'fernhill-labs/quillmark',
      'pixel-forge/pixel-forge',
      'rowan-vale/atlas-cli',
    ]);
    expect(calls).toHaveLength(6);
  });

  it('leaves the cache untouched when the fetch fails part of the way', async () => {
    const db = openDatabase(':memory:');
    await syncRepos(
      db,
      fakeGitHub(viewerPages({ first: page([node('rowan-vale/atlas-cli')]) })).github,
      options,
    );

    const failing = fakeGitHub((call) => {
      if (call.variables['cursor'] === 'c1') throw new Error('GitHub is down');
      return viewerPages({ first: page([node('rowan-vale/tinycron')], 'c1') })(call);
    });
    await expect(syncRepos(db, failing.github, options)).rejects.toMatchObject({
      failure: 'server',
    });
    expect(listRepos(db).map((repo) => repo.id)).toEqual(['rowan-vale/atlas-cli']);
  });

  it('stops asking for pages after a fixed number', async () => {
    const db = openDatabase(':memory:');
    const { github, calls } = fakeGitHub(() => ({
      viewer: { login: 'rowan-vale', repositories: page([node('rowan-vale/atlas-cli')], 'again') },
    }));
    await syncRepos(db, github, options);
    expect(calls).toHaveLength(100);
  });
});
