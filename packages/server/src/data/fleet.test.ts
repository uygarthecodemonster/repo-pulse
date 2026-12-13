import type { MovingItem, NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { mission } from '../conductor/conductor.test-support.js';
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
  team: null,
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
      agents: 0,
      isPrivate: true,
      aside: null,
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
        agents: 0,
        isPrivate: false,
        aside: null,
      },
      {
        repo: 'local:/code/scratch',
        name: 'scratch',
        state: 'quiet',
        needs: 0,
        moving: 0,
        agents: 0,
        isPrivate: true,
        aside: null,
      },
      {
        repo: 'local:/code/attic',
        name: 'attic',
        state: 'asleep',
        needs: 0,
        moving: 0,
        agents: 0,
        isPrivate: true,
        aside: null,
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

  it("says how many of Conductor's agents are live in each repository", () => {
    const budgets = mission('x', NOW.toISOString()).budgets;
    const live = (repoId: string, used: number | null) => ({
      repo: repoId,
      budgets: { ...budgets, liveAgents: used === null ? null : { used, limit: 12 } },
    });
    const fleet = buildFleet({
      repos: [pushed('a/busy', 1), pushed('a/idle', 1)],
      clones: [],
      needs: [],
      moving: [],
      missions: [live('a/busy', 3), live('a/busy', 2), live('a/idle', 0), live('a/idle', null)],
      now: NOW,
    });
    expect(Object.fromEntries(fleet.map((tile) => [tile.repo, tile.agents]))).toEqual({
      'a/busy': 5,
      'a/idle': 0,
    });
  });

  it('draws a project set aside as that, after anything it still needs, even while something moves there, and last', () => {
    const away = (repoId: string) => ({ repo: repoId, reason: 'Later', until: '2026-03-19' });
    const fleet = buildFleet({
      repos: [
        pushed('a/aside', 1),
        pushed('a/moving', 1),
        pushed('a/secret', 1),
        pushed('a/quiet', 1),
      ],
      clones: [],
      needs: [need('a/secret', 'now')],
      moving: [moving('a/aside'), moving('a/moving')],
      aside: [away('A/Aside'), away('a/secret')],
      now: NOW,
    });
    expect(fleet.map((tile) => [tile.name, tile.state, tile.aside])).toEqual([
      ['secret', 'now', { reason: 'Later', until: '2026-03-19' }],
      ['moving', 'moving', null],
      ['quiet', 'quiet', null],
      ['aside', 'aside', { reason: 'Later', until: '2026-03-19' }],
    ]);
  });
});
