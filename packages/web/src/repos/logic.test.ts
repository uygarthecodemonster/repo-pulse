import type { RepoRow } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import {
  applyView,
  filterCounts,
  localWords,
  nextSort,
  readView,
  toggleFilter,
  writeView,
} from './logic';
import { repoRow } from './repos.test-support';

const ROWS: RepoRow[] = [
  repoRow('tidewater/harbor-web', {
    needs: 2,
    urgency: 'now',
    health: 80,
    isPrivate: true,
    activity: 30,
    prs: 4,
  }),
  repoRow('rowan-vale/tinycron', {
    needs: 1,
    urgency: 'soon',
    health: 70,
    ci: 'failing',
    activity: 5,
    issues: 4,
  }),
  repoRow('rowan-vale/homelab', {
    health: 80,
    isPrivate: true,
    local: { changed: 11, untracked: 3 },
    language: 'Nix',
  }),
  repoRow('rowan-vale/atlas-cli', {
    health: 100,
    activity: 12,
    prs: 2,
    local: {},
    lastActivityAt: '2026-03-11T10:00:00.000Z',
  }),
  repoRow('rowan-vale/ledger-lite', { health: 90, local: { unpushedBranches: 1, ahead: null } }),
];
const names = (rows: readonly RepoRow[]) => rows.map((row) => row.name);
const view = (query = '') => readView(new URLSearchParams(query));

describe('readView and writeView', () => {
  it('reads the plain table from a plain address', () => {
    expect(view()).toEqual({ text: '', filters: [], sort: null, direction: 'asc' });
    expect(writeView(view()).toString()).toBe('');
  });

  it('keeps the text, the filters and the order in the address', () => {
    const read = view('q=harbor&needs=1&private=1&sort=health&dir=desc');
    expect(read).toEqual({
      text: 'harbor',
      filters: ['needs', 'private'],
      sort: 'health',
      direction: 'desc',
    });
    expect(writeView(read).toString()).toBe('q=harbor&needs=1&private=1&sort=health&dir=desc');
  });

  it('leaves out a direction that is the column’s own, and ignores what it does not know', () => {
    expect(writeView(view('sort=last')).toString()).toBe('sort=last');
    expect(view('sort=last').direction).toBe('desc');
    expect(view('sort=stars&dir=sideways&needs=yes')).toEqual({
      text: '',
      filters: [],
      sort: null,
      direction: 'asc',
    });
  });
});

describe('nextSort and toggleFilter', () => {
  it('goes from a column’s own direction to the other and back to the default order', () => {
    const first = nextSort(view(), 'health');
    expect(first).toMatchObject({ sort: 'health', direction: 'asc' });
    const second = nextSort(first, 'health');
    expect(second).toMatchObject({ sort: 'health', direction: 'desc' });
    expect(nextSort(second, 'health')).toMatchObject({ sort: null });
    expect(nextSort(second, 'name')).toMatchObject({ sort: 'name', direction: 'asc' });
  });

  it('turns a filter on and off, keeping the filters in their fixed order', () => {
    const on = toggleFilter(toggleFilter(view(), 'private'), 'needs');
    expect(on.filters).toEqual(['needs', 'private']);
    expect(toggleFilter(on, 'needs').filters).toEqual(['private']);
  });
});

describe('applyView', () => {
  it('keeps the order the rows came in until a column is chosen', () => {
    expect(names(applyView(ROWS, view()))).toEqual([
      'harbor-web',
      'tinycron',
      'homelab',
      'atlas-cli',
      'ledger-lite',
    ]);
  });

  it('finds rows by owner, name or language, with every word matching', () => {
    expect(names(applyView(ROWS, view('q=tide')))).toEqual(['harbor-web']);
    expect(names(applyView(ROWS, view('q=NIX')))).toEqual(['homelab']);
    expect(names(applyView(ROWS, view('q=rowan+li')))).toEqual(['atlas-cli', 'ledger-lite']);
    expect(applyView(ROWS, view('q=nothing-like-this'))).toEqual([]);
  });

  it('applies every filter that is on', () => {
    expect(names(applyView(ROWS, view('needs=1')))).toEqual(['harbor-web', 'tinycron']);
    expect(names(applyView(ROWS, view('dirty=1')))).toEqual(['homelab', 'ledger-lite']);
    expect(names(applyView(ROWS, view('ci=1')))).toEqual(['tinycron']);
    expect(names(applyView(ROWS, view('private=1&needs=1')))).toEqual(['harbor-web']);
  });

  it('orders by a column in either direction, and never shuffles equal rows', () => {
    expect(names(applyView(ROWS, view('sort=health')))).toEqual([
      'tinycron',
      'harbor-web',
      'homelab',
      'ledger-lite',
      'atlas-cli',
    ]);
    expect(names(applyView(ROWS, view('sort=health&dir=desc')))[0]).toBe('atlas-cli');
    expect(names(applyView(ROWS, view('sort=name')))[0]).toBe('atlas-cli');
    expect(names(applyView(ROWS, view('sort=activity'))).slice(0, 3)).toEqual([
      'harbor-web',
      'atlas-cli',
      'tinycron',
    ]);
    expect(names(applyView(ROWS, view('sort=prs'))).slice(0, 2)).toEqual([
      'harbor-web',
      'atlas-cli',
    ]);
    expect(names(applyView(ROWS, view('sort=issues')))[0]).toBe('tinycron');
    expect(names(applyView(ROWS, view('sort=last')))[0]).toBe('atlas-cli');
  });
});

describe('filterCounts', () => {
  it('says how many rows each filter would show', () => {
    expect(filterCounts(ROWS)).toEqual({ needs: 2, dirty: 2, ci: 1, private: 2 });
  });
});

describe('localWords', () => {
  const local = (changes: Partial<NonNullable<RepoRow['local']>>) =>
    localWords({
      path: '/home/rowan/code/x',
      branch: 'main',
      changed: 0,
      untracked: 0,
      ahead: 0,
      behind: 0,
      stashes: 0,
      unpushedBranches: 0,
      ...changes,
    });

  it('says nothing about a clean clone', () => {
    expect(local({})).toEqual([]);
    expect(local({ ahead: null, behind: null })).toEqual([]);
  });

  it('says what is unsaved first, then how the branch compares with its upstream', () => {
    expect(local({ changed: 11, untracked: 3, ahead: 2, behind: 1, stashes: 1 })).toEqual([
      '14 changed',
      '2 to push',
      '1 to pull',
      '1 stash',
    ]);
    expect(local({ unpushedBranches: 2, stashes: 3 })).toEqual([
      '2 branches not pushed',
      '3 stashes',
    ]);
    expect(local({ unpushedBranches: 1 })).toEqual(['1 branch not pushed']);
  });
});
