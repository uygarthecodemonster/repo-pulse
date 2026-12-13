import { describe, expect, it } from 'vitest';
import { CONDUCTOR_URL } from '../conductor/conductor.test-support.js';
import { defaultConfig } from '../config/schema.js';
import { configView, writeConfigView } from '../config/view.js';
import { setItemState } from '../db/item-state.js';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveCommits } from '../github/commit-store.js';
import { saveEvents } from '../github/events.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { saveCheck, writeStatus } from '../preflight/store.js';
import { clone, daysAgo, finding, issue, NOW, pr, repo, run, VIEWER } from './data.test-support.js';
import { loadRepoDetail, loadRepoRows } from './repos.js';

const HARBOR = 'tidewater/harbor-web';
const ATLAS = 'rowan-vale/atlas-cli';

function cache() {
  const db = openDatabase(':memory:');
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  replaceRepos(db, [
    repo(HARBOR, { description: 'The storefront', isArchived: true }),
    repo(ATLAS),
  ]);
  saveWork(db, [
    { kind: 'pr', item: pr({ id: 'conflict', mergeable: 'CONFLICTING' }) },
    {
      kind: 'pr',
      item: pr({ id: 'merged', number: 400, state: 'MERGED', mergedAt: NOW.toISOString() }),
    },
    { kind: 'pr', item: pr({ id: 'elsewhere', repository: { nameWithOwner: ATLAS } }) },
    { kind: 'issue', item: issue({ id: 'open', repository: { nameWithOwner: HARBOR } }) },
    {
      kind: 'issue',
      item: issue({
        id: 'closed',
        state: 'CLOSED',
        closedAt: daysAgo(30),
        repository: { nameWithOwner: HARBOR },
      }),
    },
  ]);
  saveClone(db, clone({ repoId: HARBOR, path: '/code/harbor-web', name: 'harbor-web' }));
  saveClone(db, clone({ repoId: null, path: '/code/scratch', name: 'scratch', hasRemote: false }));
  saveRuns(db, [run({ id: 1 }, HARBOR), run({ id: 2 }, ATLAS)]);
  saveCommits(db, [
    { repo: HARBOR, oid: 'c1', at: NOW.toISOString(), additions: 1, deletions: 1 },
    { repo: HARBOR, oid: 'old', at: daysAgo(200), additions: 1, deletions: 1 },
  ]);
  saveEvents(db, [
    {
      id: 'e1',
      kind: 'comment',
      repo: HARBOR,
      actor: 'imani-o',
      at: daysAgo(1),
      title: 'A comment',
      number: 400,
      detail: null,
      url: 'https://github.com/tidewater/harbor-web/pull/400',
    },
    {
      id: 'e2',
      kind: 'push',
      repo: ATLAS,
      actor: 'imani-o',
      at: daysAgo(1),
      title: 'main',
      number: null,
      detail: null,
      url: 'https://github.com/rowan-vale/atlas-cli',
    },
  ]);
  return db;
}

describe('loadRepoRows', () => {
  it('lists every repository and local-only clone, what needs the user first', () => {
    const rows = loadRepoRows(cache(), NOW, 'UTC');
    expect(rows.map((row) => [row.id, row.needs])).toEqual([
      [HARBOR, 1],
      [ATLAS, 0],
      ['local:/code/scratch', 0],
    ]);
    expect(rows[0]?.activity.at(-1)).toBe(1);
    expect(rows[0]?.activity.reduce((sum, count) => sum + count, 0)).toBe(1);
    expect(rows[0]?.ci.state).toBe('passing');
  });

  it('counts the secrets preflight found in a clone against its repository', () => {
    const db = cache();
    saveCheck(db, {
      clone: '/code/scratch',
      stateKey: 'a'.repeat(64),
      checkedAt: NOW.toISOString(),
      ok: true,
      findings: [finding()],
    });
    const row = loadRepoRows(db, NOW, 'UTC').find((entry) => entry.id === 'local:/code/scratch');
    expect(row?.health.reasons[0]).toMatchObject({ signal: 'secret', points: -40 });
    expect(row).toMatchObject({ needs: 1, urgency: 'now' });
  });

  it('does not count what the user put away', () => {
    const db = cache();
    setItemState(db, 'conflict:conflict', null, NOW);
    expect(loadRepoRows(db, NOW, 'UTC').find((row) => row.id === HARBOR)).toMatchObject({
      needs: 0,
      urgency: null,
    });
  });
});

describe('loadRepoDetail', () => {
  it('gathers everything about one repository', () => {
    const detail = loadRepoDetail(cache(), HARBOR, NOW, 'UTC');
    expect(detail).toMatchObject({
      row: { id: HARBOR, needs: 1 },
      description: 'The storefront',
      isArchived: true,
      hidden: 0,
      // Conductor is off, and it is archived.
      sendTeam: null,
    });
    expect(detail?.needs.map((need) => need.id)).toEqual(['conflict:conflict']);
    expect(detail?.done.map((item) => item.id)).toEqual(['merged:merged']);
    expect(detail?.moving).toEqual([]);
    expect(detail?.clones.map((entry) => entry.path)).toEqual(['/code/harbor-web']);
    expect(detail?.preflight).toEqual({ state: 'unknown', version: null, clones: [] });
    expect(detail?.pullRequests.map((entry) => entry.id)).toEqual(['conflict']);
    expect(detail?.issues.map((entry) => entry.id)).toEqual(['open']);
    expect(detail?.runs.map((entry) => entry.id)).toEqual([1]);
    expect(detail?.feed.map((entry) => [entry.id, entry.involvesMe])).toEqual([
      ['ci:1', true],
      ['e1', true],
    ]);
  });

  it('describes a clone that has no repository on GitHub', () => {
    const detail = loadRepoDetail(cache(), 'local:/code/scratch', NOW, 'UTC');
    expect(detail).toMatchObject({
      row: { relation: 'local', name: 'scratch' },
      description: null,
      isArchived: false,
      pullRequests: [],
      runs: [],
      feed: [],
    });
    expect(detail?.clones).toHaveLength(1);
  });

  it('carries what preflight found in the clones of this repository, and of no other', () => {
    const db = cache();
    writeStatus(db, { state: 'ready', version: '0.3.0' }, NOW);
    for (const folder of ['/code/harbor-web', '/code/scratch']) {
      saveCheck(db, {
        clone: folder,
        stateKey: 'a'.repeat(64),
        checkedAt: NOW.toISOString(),
        ok: true,
        findings: [finding()],
      });
    }
    const detail = loadRepoDetail(db, HARBOR, NOW, 'UTC');
    expect(detail?.preflight).toMatchObject({ state: 'ready', version: '0.3.0' });
    expect(detail?.preflight.clones.map((entry) => entry.clone)).toEqual(['/code/harbor-web']);
    expect(detail?.needs[0]).toMatchObject({ kind: 'secret', urgency: 'now' });
  });

  it('links to send a team to a repository on GitHub while Conductor is on, never to a folder or an archive', () => {
    const db = cache();
    const config = defaultConfig();
    config.conductor.url = CONDUCTOR_URL;
    writeConfigView(db, configView(config), NOW);
    const link = loadRepoDetail(db, ATLAS, NOW, 'UTC')?.sendTeam ?? '';
    const url = new URL(link);
    expect(`${url.origin}${url.pathname}`).toBe(`${CONDUCTOR_URL}/missions/new`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      repo: ATLAS,
      task: 'Work on atlas-cli.',
      source: 'repo-pulse',
    });
    expect(loadRepoDetail(db, HARBOR, NOW, 'UTC')?.sendTeam).toBeNull();
    expect(loadRepoDetail(db, 'local:/code/scratch', NOW, 'UTC')?.sendTeam).toBeNull();
  });

  it('is null for a repository the cache does not know', () => {
    expect(loadRepoDetail(cache(), 'no/such', NOW, 'UTC')).toBeNull();
  });
});
