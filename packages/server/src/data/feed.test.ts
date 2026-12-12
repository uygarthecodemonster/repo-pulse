import type { FeedEvent } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { daysAgo, issue, pr, run, VIEWER } from './data.test-support.js';
import { buildFeed, type FeedFilter, type FeedInput } from './feed.js';

const event = (id: string, changes: Partial<FeedEvent> = {}): FeedEvent => ({
  id,
  kind: 'push',
  repo: 'tidewater/harbor-web',
  actor: 'imani-o',
  at: daysAgo(1),
  title: 'main',
  number: null,
  detail: null,
  url: 'https://github.com/tidewater/harbor-web/commits/main',
  ...changes,
});
const feed = (input: Partial<FeedInput>, filter?: FeedFilter) =>
  buildFeed(
    { viewer: VIEWER, events: [], runs: [], pullRequests: [], issues: [], ...input },
    filter,
  );

describe('buildFeed', () => {
  it('merges events and finished workflow runs, newest first', () => {
    const runs = [
      run({ id: 1, updated_at: daysAgo(0.5) }),
      run({ id: 2, conclusion: 'failure', head_branch: null, updated_at: daysAgo(2), actor: null }),
      run({ id: 3, status: 'in_progress', conclusion: null }),
      run({ id: 4, conclusion: 'cancelled' }),
    ];
    const entries = feed({ events: [event('e1'), event('e2', { at: daysAgo(3) })], runs });
    expect(entries.map((entry) => entry.id)).toEqual(['ci:1', 'e1', 'ci:2', 'e2']);
    expect(entries[0]).toEqual({
      id: 'ci:1',
      kind: 'ci',
      repo: 'rowan-vale/atlas-cli',
      actor: 'rowan-vale',
      at: daysAgo(0.5),
      title: 'CI on main',
      number: null,
      detail: 'Passed',
      url: 'https://github.com/rowan-vale/atlas-cli/actions/runs/9001',
      involvesMe: true,
    });
    expect(entries[2]).toMatchObject({
      title: 'CI',
      detail: 'Failed',
      actor: 'ghost',
      involvesMe: false,
    });
  });

  it('marks what the user did and what happened to something of theirs', () => {
    const entries = feed({
      pullRequests: [pr({ number: 482 })],
      issues: [issue({ number: 57, repository: { nameWithOwner: 'tidewater/harbor-web' } })],
      events: [
        event('mine', { actor: 'Rowan-Vale' }),
        event('on-my-pr', { kind: 'comment', number: 482 }),
        event('on-my-issue', { kind: 'comment', number: 57 }),
        event('same-number-elsewhere', { kind: 'comment', number: 482, repo: 'other/repo' }),
        event('unrelated', { kind: 'comment', number: 9 }),
      ],
      runs: [
        run(
          { id: 7, head_branch: 'feat/server-actions', actor: { login: 'imani-o' } },
          'tidewater/harbor-web',
        ),
      ],
    });
    const involved = Object.fromEntries(entries.map((entry) => [entry.id, entry.involvesMe]));
    expect(involved).toEqual({
      mine: true,
      'on-my-pr': true,
      'on-my-issue': true,
      'same-number-elsewhere': false,
      unrelated: false,
      'ci:7': true,
    });
  });

  it('involves nobody before the first sync', () => {
    expect(feed({ viewer: null, events: [event('e')] })[0]?.involvesMe).toBe(false);
  });

  it('filters by repository, kind and involvement, and stops at the limit', () => {
    const events = [
      event('a', { at: daysAgo(1) }),
      event('b', { at: daysAgo(2), kind: 'release', repo: 'rowan-vale/atlas-cli' }),
      event('c', { at: daysAgo(3), kind: 'comment', actor: VIEWER }),
      event('d', { at: daysAgo(4) }),
    ];
    const ids = (filter: FeedFilter) => feed({ events }, filter).map((entry) => entry.id);
    expect(ids({ repo: 'rowan-vale/atlas-cli' })).toEqual(['b']);
    expect(ids({ kinds: ['push'] })).toEqual(['a', 'd']);
    expect(ids({ kinds: ['release', 'comment'] })).toEqual(['b', 'c']);
    expect(ids({ involvesMe: true })).toEqual(['c']);
    expect(ids({ limit: 2 })).toEqual(['a', 'b']);
    expect(ids({ limit: -1 })).toEqual([]);
    expect(ids({ repo: null, kinds: [], involvesMe: false })).toEqual(['a', 'b', 'c', 'd']);
  });
});
