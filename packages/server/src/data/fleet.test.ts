import type { MovingItem, NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { clone, daysAgo, NOW, repo } from './data.test-support.js';
import { buildFleet } from './fleet.js';

const need = (repoId: string, urgency: NeedItem['urgency']): NeedItem => ({
  id: `${repoId}:${urgency}`,
  kind: 'conflict',
  urgency,
  repo: repoId,
  title: '',
  evidence: '',
  risk: '',
  since: daysAgo(1),
  primary: { label: '', method: 'link', target: '' },
  more: [],
});
const moving = (repoId: string): MovingItem => ({
  id: `m:${repoId}`,
  kind: 'in-review',
  repo: repoId,
  title: '',
  detail: '',
  since: daysAgo(1),
  progress: null,
  url: null,
});
const pushed = (name: string, days: number | null, extra = {}) =>
  repo(name, { pushedAt: days === null ? null : daysAgo(days), ...extra });

describe('buildFleet', () => {
  it('colours each tile by the most urgent thing in it, and puts the lit tiles first', () => {
    const fleet = buildFleet({
      repos: [
        pushed('a/asleep', 31),
        pushed('a/quiet', 29),
        pushed('a/moving', 40),
        pushed('a/later', 2),
        pushed('a/soon', 2),
        pushed('a/now', 400, { visibility: 'PRIVATE' }),
        pushed('a/never', null),
      ],
      clones: [],
      needs: [
        need('a/later', 'later'),
        need('a/soon', 'soon'),
        need('a/soon', 'later'),
        need('a/now', 'later'),
        need('a/now', 'now'),
      ],
      moving: [moving('a/moving'), moving('a/soon'), moving('a/moving')],
      now: NOW,
    });
    expect(fleet.map((tile) => [tile.name, tile.state, tile.needs, tile.moving])).toEqual([
      ['now', 'now', 2, 0],
      ['soon', 'soon', 2, 1],
      ['later', 'later', 1, 0],
      ['moving', 'moving', 0, 2],
      ['quiet', 'quiet', 0, 0],
      ['asleep', 'asleep', 0, 0],
      ['never', 'asleep', 0, 0],
    ]);
    expect(fleet[0]).toEqual({
      repo: 'a/now',
      name: 'now',
      state: 'now',
      needs: 2,
      moving: 0,
      isPrivate: true,
    });
    expect(fleet[1]?.isPrivate).toBe(false);
  });

  it('orders tiles of one state by what needs the user, then by the latest activity, then by name', () => {
    const fleet = buildFleet({
      repos: [
        pushed('a/old', 20),
        pushed('a/new', 1),
        pushed('a/b-same', 5),
        pushed('a/a-same', 5),
        pushed('a/busy', 25),
      ],
      clones: [],
      needs: ['a/old', 'a/new', 'a/b-same', 'a/a-same', 'a/busy', 'a/busy'].map((id) =>
        need(id, 'soon'),
      ),
      moving: [],
      now: NOW,
    });
    expect(fleet.map((tile) => tile.name)).toEqual(['busy', 'new', 'a-same', 'b-same', 'old']);
  });

  it('adds a tile for a clone with no repository on GitHub, and keeps a repository awake that is worked on locally', () => {
    const fleet = buildFleet({
      repos: [pushed('rowan-vale/atlas-cli', 90)],
      clones: [
        clone({ lastCommitAt: daysAgo(1) }),
        clone({ path: '/code/scratch', name: 'scratch', repoId: null, lastCommitAt: daysAgo(3) }),
        clone({ path: '/code/attic', name: 'attic', repoId: null, lastCommitAt: null }),
      ],
      needs: [],
      moving: [],
      now: NOW,
    });
    expect(fleet).toEqual([
      {
        repo: 'rowan-vale/atlas-cli',
        name: 'atlas-cli',
        state: 'quiet',
        needs: 0,
        moving: 0,
        isPrivate: false,
      },
      {
        repo: 'local:/code/scratch',
        name: 'scratch',
        state: 'quiet',
        needs: 0,
        moving: 0,
        isPrivate: true,
      },
      {
        repo: 'local:/code/attic',
        name: 'attic',
        state: 'asleep',
        needs: 0,
        moving: 0,
        isPrivate: true,
      },
    ]);
  });

  it('shows one tile for a repository that is cloned twice', () => {
    const twice = [
      clone({ path: '/a', repoId: null, name: 'x' }),
      clone({ path: '/a', repoId: null, name: 'x' }),
    ];
    expect(buildFleet({ repos: [], clones: twice, needs: [], moving: [], now: NOW })).toHaveLength(
      1,
    );
  });
});
