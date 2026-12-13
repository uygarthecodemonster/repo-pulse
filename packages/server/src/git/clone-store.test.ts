import type { LocalClone } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listClones, removeClonesExcept, saveClone } from './clone-store.js';

const T1 = '2026-03-09T10:00:00.000Z';
const T2 = '2026-03-09T10:00:30.000Z';
const T3 = '2026-03-09T10:01:00.000Z';

function clone(changes: Partial<LocalClone> = {}): LocalClone {
  return {
    path: '/home/sam/code/atlas-cli',
    name: 'atlas-cli',
    repoId: 'rowan-vale/atlas-cli',
    hasRemote: true,
    branch: 'main',
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: 0,
    staged: 0,
    conflicted: 0,
    untracked: 0,
    stashes: 0,
    unpushedBranches: [],
    lastCommitAt: '2026-03-08T18:00:00.000Z',
    ownCommitAt: '2026-03-07T09:30:00.000Z',
    scannedAt: T1,
    ...changes,
  };
}

describe('saveClone and listClones', () => {
  it('returns what was stored, field for field', () => {
    const db = openDatabase(':memory:');
    const detached = clone({
      path: '/home/sam/code/scratch',
      name: 'scratch',
      repoId: null,
      hasRemote: false,
      branch: null,
      upstream: null,
      ahead: null,
      behind: null,
      lastCommitAt: null,
      ownCommitAt: null,
    });
    const dirty = clone({
      changed: 3,
      staged: 1,
      untracked: 2,
      stashes: 1,
      ahead: 4,
      unpushedBranches: ['main', 'feat/x'],
    });
    saveClone(db, detached);
    saveClone(db, dirty);
    expect(listClones(db)).toEqual([
      { ...dirty, dirtySince: T1, unpushedSince: T1 },
      { ...detached, dirtySince: null, unpushedSince: null },
    ]);
  });

  it('replaces what was known about the same folder', () => {
    const db = openDatabase(':memory:');
    saveClone(db, clone({ branch: 'main' }));
    saveClone(db, clone({ branch: 'feat/next', scannedAt: T2 }));
    expect(listClones(db)).toMatchObject([{ branch: 'feat/next', scannedAt: T2 }]);
  });

  it('remembers when uncommitted work was first seen, until the tree is clean again', () => {
    const db = openDatabase(':memory:');
    expect(saveClone(db, clone({ scannedAt: T1 })).dirtySince).toBeNull();
    expect(saveClone(db, clone({ scannedAt: T2, untracked: 1 })).dirtySince).toBe(T2);
    expect(saveClone(db, clone({ scannedAt: T3, changed: 5 })).dirtySince).toBe(T2);
    expect(saveClone(db, clone({ scannedAt: T3 })).dirtySince).toBeNull();
  });

  it('remembers when unpushed commits were first seen, until they are pushed', () => {
    const db = openDatabase(':memory:');
    expect(saveClone(db, clone({ scannedAt: T1, ahead: 2 })).unpushedSince).toBe(T1);
    expect(
      saveClone(db, clone({ scannedAt: T2, ahead: 0, unpushedBranches: ['feat/x'] })).unpushedSince,
    ).toBe(T1);
    expect(saveClone(db, clone({ scannedAt: T3 })).unpushedSince).toBeNull();
    expect(saveClone(db, clone({ scannedAt: T3, ahead: null })).unpushedSince).toBeNull();
  });
});

describe('removeClonesExcept', () => {
  it('forgets the clones that were not found again', () => {
    const db = openDatabase(':memory:');
    for (const name of ['a', 'b', 'c']) saveClone(db, clone({ path: `/code/${name}`, name }));
    expect(removeClonesExcept(db, ['/code/a', '/code/c', '/code/new'])).toBe(1);
    expect(listClones(db).map((c) => c.name)).toEqual(['a', 'c']);
    expect(removeClonesExcept(db, [])).toBe(2);
    expect(listClones(db)).toEqual([]);
  });
});
