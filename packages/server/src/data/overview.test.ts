import { describe, expect, it } from 'vitest';
import { setItemState } from '../db/item-state.js';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { clone, daysAgo, issue, NOW, pr, repo, run, VIEWER } from './data.test-support.js';
import { recordNeeds } from './need-log.js';
import { cachedViewer, loadNeeds, loadOverview } from './overview.js';

const options = { now: NOW, timeZone: 'UTC' };

/** A cache with one repository of each kind of state. */
function cache() {
  const db = openDatabase(':memory:');
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  replaceRepos(db, [
    repo('tidewater/harbor-web'),
    repo('rowan-vale/atlas-cli'),
    repo('rowan-vale/tinycron', { pushedAt: daysAgo(200) }),
  ]);
  saveWork(db, [
    { kind: 'pr', item: pr({ id: 'conflict', mergeable: 'CONFLICTING' }) },
    {
      kind: 'pr',
      item: pr({ id: 'review', repository: { nameWithOwner: 'rowan-vale/atlas-cli' } }),
    },
    {
      kind: 'pr',
      item: pr({
        id: 'merged',
        state: 'MERGED',
        mergedAt: NOW.toISOString(),
        repository: { nameWithOwner: 'rowan-vale/atlas-cli' },
      }),
    },
    {
      kind: 'issue',
      item: issue({
        id: 'closed',
        state: 'CLOSED',
        closedAt: NOW.toISOString(),
        repository: { nameWithOwner: 'tidewater/harbor-web' },
      }),
    },
  ]);
  saveClone(db, clone({ path: '/code/scratch', name: 'scratch', repoId: null, hasRemote: false }));
  saveRuns(db, [
    run({ id: 1, status: 'in_progress', conclusion: null, run_started_at: NOW.toISOString() }),
  ]);
  saveCommits(db, [
    { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: NOW.toISOString(), additions: 1, deletions: 1 },
    { repo: 'tidewater/harbor-web', oid: 'c2', at: NOW.toISOString(), additions: 1, deletions: 1 },
    { repo: 'rowan-vale/atlas-cli', oid: 'old', at: daysAgo(20), additions: 1, deletions: 1 },
  ]);
  return db;
}

describe('cachedViewer', () => {
  it('is null before the first sync', () => {
    const db = openDatabase(':memory:');
    expect(cachedViewer(db)).toBeNull();
    writeSyncState(db, VIEWER_KEY, '', NOW);
    expect(cachedViewer(db)).toBeNull();
  });
});

describe('loadOverview', () => {
  it('is empty, with a full week and no tiles, for an empty cache', () => {
    const overview = loadOverview(openDatabase(':memory:'), options);
    expect(overview).toMatchObject({ needs: [], moving: [], done: [], fleet: [], hidden: 0 });
    expect(overview.week).toHaveLength(7);
  });

  it('puts every item in exactly one of the three states', () => {
    const overview = loadOverview(cache(), options);
    expect(overview.needs.map((need) => need.id)).toEqual(['conflict:conflict']);
    expect(overview.moving.map((item) => item.id)).toEqual(['ci-running:1', 'pr:review']);
    expect(overview.done.map((item) => item.id).sort()).toEqual(['closed:closed', 'merged:merged']);
    expect(overview.week[0]).toMatchObject({ day: '2026-03-09', commits: 2, merged: 1, closed: 1 });
    expect(overview.fleet.map((tile) => [tile.name, tile.state])).toEqual([
      ['harbor-web', 'soon'],
      ['atlas-cli', 'moving'],
      ['scratch', 'quiet'],
      ['tinycron', 'asleep'],
    ]);
  });

  it('hides what the user put away, without letting it reappear as moving', () => {
    const db = cache();
    setItemState(db, 'conflict:conflict', null, NOW);
    const overview = loadOverview(db, options);
    expect(overview.needs).toEqual([]);
    expect(overview.hidden).toBe(1);
    expect(overview.moving.map((item) => item.id)).not.toContain('pr:conflict');
    expect(overview.fleet.find((tile) => tile.name === 'harbor-web')?.state).toBe('quiet');
    expect(loadNeeds(db, NOW)).toHaveLength(1);
  });

  it('shows cleared problems as done', () => {
    const db = cache();
    recordNeeds(db, loadNeeds(db, NOW), new Date(NOW.getTime() - 3_600_000));
    saveWork(db, [{ kind: 'pr', item: pr({ id: 'conflict' }) }]);
    recordNeeds(db, loadNeeds(db, NOW), NOW);
    const overview = loadOverview(db, options);
    expect(overview.done.map((item) => item.kind)).toContain('resolved');
    expect(overview.week[0]?.resolved).toBe(1);
  });

  it('filters the lanes to one repository and keeps the fleet whole', () => {
    const overview = loadOverview(cache(), { ...options, repo: 'rowan-vale/atlas-cli' });
    expect(overview.needs).toEqual([]);
    expect(overview.moving.map((item) => item.id)).toEqual(['ci-running:1', 'pr:review']);
    expect(overview.done.map((item) => item.id)).toEqual(['merged:merged']);
    expect(overview.week[0]).toMatchObject({ commits: 1, merged: 1, closed: 0 });
    expect(overview.fleet).toHaveLength(4);
  });

  it('uses the current time and the machine’s time zone by default', () => {
    expect(loadOverview(cache()).week).toHaveLength(7);
  });
});
