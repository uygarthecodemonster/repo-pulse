import { describe, expect, it } from 'vitest';
import { mission, seedConductor } from '../conductor/conductor.test-support.js';
import { openDatabase } from '../db/open.js';
import { listPauses, setPause } from '../db/project-pauses.js';
import { saveClone } from '../git/clone-store.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { saveWork } from '../github/work-store.js';
import { clone, daysAgo, NOW, pr, repo } from './data.test-support.js';
import { knownProject, loadAside, removeEndedPauses } from './load-aside.js';

/** A cache with a repository, a clone of it, a clone with no remote and a team's project. */
function cache() {
  const db = openDatabase(':memory:');
  replaceRepos(db, [repo('rowan-vale/atlas-cli'), repo('tidewater/harbor-api')]);
  saveClone(db, clone({ path: 'C:\\code\\atlas-cli' }));
  saveClone(db, clone({ path: 'C:\\code\\Scratch', name: 'Scratch', repoId: null }));
  seedConductor(db, {
    readAt: NOW.toISOString(),
    missions: [mission('m-1', daysAgo(1), { repo: 'fernhill-labs/notes-engine' })],
  });
  return db;
}

const set = (
  db: ReturnType<typeof cache>,
  repoId: string,
  changes: { until?: string; endsOnActivity?: boolean; since?: Date } = {},
) => {
  setPause(
    db,
    {
      repo: repoId,
      reason: 'Waiting for the API freeze',
      until: changes.until ?? '2026-03-19',
      endsOnActivity: changes.endsOnActivity ?? true,
    },
    changes.since ?? new Date(daysAgo(3)),
  );
};

describe('loadAside', () => {
  it('is nothing when nothing is set aside', () => {
    expect(loadAside(cache(), NOW, 'UTC')).toEqual([]);
  });

  it('lists the breaks that hold, with the names their tiles show', () => {
    const db = cache();
    set(db, 'tidewater/harbor-api', { endsOnActivity: false });
    set(db, 'local:C:\\code\\Scratch');
    set(db, 'rowan-vale/atlas-cli', { until: '2026-03-08' });
    expect(loadAside(db, NOW, 'UTC')).toEqual([
      {
        repo: 'local:C:\\code\\Scratch',
        name: 'Scratch',
        reason: 'Waiting for the API freeze',
        until: '2026-03-19',
        endsOnActivity: true,
      },
      {
        repo: 'tidewater/harbor-api',
        name: 'harbor-api',
        reason: 'Waiting for the API freeze',
        until: '2026-03-19',
        endsOnActivity: false,
      },
    ]);
  });

  it('counts the last day on the user calendar, not on the server clock', () => {
    const db = cache();
    set(db, 'tidewater/harbor-api', { until: '2026-03-09' });
    const lateEvening = new Date('2026-03-09T23:30:00.000Z');
    expect(loadAside(db, lateEvening, 'UTC')).toHaveLength(1);
    // Already the 10th in Amsterdam.
    expect(loadAside(db, lateEvening, 'Europe/Amsterdam')).toEqual([]);
  });

  it('ends a break when the user commits to the project after setting it aside', () => {
    const db = cache();
    set(db, 'rowan-vale/atlas-cli');
    saveCommits(db, [
      { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: daysAgo(4), additions: 1, deletions: 1 },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toHaveLength(1);
    saveCommits(db, [
      { repo: 'rowan-vale/atlas-cli', oid: 'c2', at: daysAgo(1), additions: 1, deletions: 1 },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toEqual([]);
  });

  it("keeps a break when someone else merges the user's pull request, and ends it on their own commit", () => {
    const db = cache();
    set(db, 'rowan-vale/atlas-cli');
    // Squash merged on GitHub by a collaborator: the user's by author, dated when it was merged.
    saveCommits(db, [
      {
        repo: 'rowan-vale/atlas-cli',
        oid: 'squash',
        at: daysAgo(1),
        additions: 1,
        deletions: 1,
        committedByUser: false,
      },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toHaveLength(1);
    expect(removeEndedPauses(db, NOW, 'UTC')).toBe(0);
    saveCommits(db, [
      {
        repo: 'rowan-vale/atlas-cli',
        oid: 'own',
        at: daysAgo(1),
        additions: 1,
        deletions: 1,
        committedByUser: true,
      },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toEqual([]);
  });

  it('keeps a break when a team started before it works on, and ends it when the user starts one', () => {
    const db = cache();
    set(db, 'fernhill-labs/notes-engine');
    seedConductor(db, {
      readAt: NOW.toISOString(),
      missions: [
        mission('m-1', daysAgo(1), {
          repo: 'fernhill-labs/notes-engine',
          startedAt: daysAgo(5),
          lastProgressAt: daysAgo(1),
        }),
      ],
    });
    expect(loadAside(db, NOW, 'UTC')).toHaveLength(1);
    seedConductor(db, {
      readAt: NOW.toISOString(),
      missions: [
        mission('m-2', daysAgo(1), { repo: 'fernhill-labs/notes-engine', startedAt: daysAgo(1) }),
      ],
    });
    expect(loadAside(db, NOW, 'UTC')).toEqual([]);
  });

  it("keeps a break when someone comments on the user's pull request, and ends it on a new one", () => {
    const db = cache();
    set(db, 'tidewater/harbor-web');
    saveWork(db, [
      { kind: 'pr', item: pr({ id: 'p-1', createdAt: daysAgo(20), updatedAt: daysAgo(1) }) },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toHaveLength(1);
    saveWork(db, [
      { kind: 'pr', item: pr({ id: 'p-2', createdAt: daysAgo(1), updatedAt: daysAgo(1) }) },
    ]);
    expect(loadAside(db, NOW, 'UTC')).toEqual([]);
  });
});

describe('removeEndedPauses', () => {
  it('forgets the breaks that are over and keeps the others', () => {
    const db = cache();
    expect(removeEndedPauses(db, NOW, 'UTC')).toBe(0);
    set(db, 'tidewater/harbor-api');
    set(db, 'rowan-vale/atlas-cli', { until: '2026-03-08' });
    expect(removeEndedPauses(db, NOW, 'UTC')).toBe(1);
    expect(listPauses(db).map((pause) => pause.repo)).toEqual(['tidewater/harbor-api']);
  });

  it('forgets a break the user ended by working on the project', () => {
    const db = cache();
    set(db, 'rowan-vale/atlas-cli');
    set(db, 'tidewater/harbor-api', { endsOnActivity: false });
    saveCommits(db, [
      { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: daysAgo(1), additions: 1, deletions: 1 },
      { repo: 'tidewater/harbor-api', oid: 'c2', at: daysAgo(1), additions: 1, deletions: 1 },
    ]);
    expect(removeEndedPauses(db, NOW, 'UTC')).toBe(1);
    expect(listPauses(db).map((pause) => pause.repo)).toEqual(['tidewater/harbor-api']);
  });
});

describe('knownProject', () => {
  it('names a repository, a clone or a team project the way the cache does', () => {
    const db = cache();
    expect(knownProject(db, 'rowan-vale/atlas-cli')).toBe('rowan-vale/atlas-cli');
    expect(knownProject(db, 'Tidewater/Harbor-API')).toBe('tidewater/harbor-api');
    expect(knownProject(db, 'local:c:/code/scratch')).toBe('local:C:\\code\\Scratch');
    expect(knownProject(db, 'fernhill-labs/notes-engine')).toBe('fernhill-labs/notes-engine');
  });

  it('is null for a project the cache does not know', () => {
    expect(knownProject(cache(), 'rowan-vale/unknown')).toBeNull();
    expect(knownProject(cache(), 'local:C:\\code\\elsewhere')).toBeNull();
  });
});
