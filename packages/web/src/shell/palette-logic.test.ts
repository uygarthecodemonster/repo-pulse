import type { PullSummary } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { findJumps, HELP, jumpsOf } from './palette-logic';

const VIEWS = [
  { to: '/', label: 'Overview' },
  { to: '/repos', label: 'Repositories' },
  { to: '/activity', label: 'Activity' },
];
const REPOS = [
  { id: 'tidewater/harbor-web', name: 'harbor-web', owner: 'tidewater', language: 'TypeScript' },
  { id: 'tidewater/harbor-api', name: 'harbor-api', owner: 'tidewater', language: 'Go' },
  { id: 'rowan-vale/atlas-cli', name: 'atlas-cli', owner: 'rowan-vale', language: 'Rust' },
  { id: 'local:C:\\code\\scratch', name: 'scratch', owner: null, language: null },
];
const pull = (changes: Partial<PullSummary>): PullSummary => ({
  id: 'PR_1',
  repo: 'tidewater/harbor-web',
  number: 412,
  title: 'Cache the tide tables',
  url: 'https://github.com/tidewater/harbor-web/pull/412',
  author: 'imani-o',
  isDraft: false,
  mine: false,
  ...changes,
});
const PULLS = [
  pull({}),
  pull({ id: 'PR_2', repo: 'rowan-vale/atlas-cli', number: 9, title: 'Read the harbor chart' }),
];
const jumps = jumpsOf(VIEWS, REPOS, PULLS);
const labels = (text: string, limit?: number) =>
  findJumps(jumps, text, limit).map((jump) => jump.label);

describe('jumpsOf', () => {
  it('sends a view and a repository to a page here, and a pull request to GitHub', () => {
    const to = (id: string) => {
      const jump = jumps.find((entry) => entry.id === id);
      return [jump?.to, jump?.external, jump?.detail];
    };
    expect(to('view:/repos')).toEqual(['/repos', false, '']);
    expect(to('repo:tidewater/harbor-web')).toEqual([
      '/repos/tidewater/harbor-web',
      false,
      'tidewater',
    ]);
    expect(to('repo:local:C:\\code\\scratch')).toEqual([
      '/repos/local%3AC%3A%5Ccode%5Cscratch',
      false,
      'On this machine only',
    ]);
    expect(to('pull:PR_1')).toEqual([
      'https://github.com/tidewater/harbor-web/pull/412',
      true,
      'harbor-web #412',
    ]);
    expect(to('help')).toEqual([HELP, false, '']);
  });
});

describe('findJumps', () => {
  it('lists the views and the first repositories when nothing is typed', () => {
    expect(labels('')).toEqual([
      'Overview',
      'Repositories',
      'Activity',
      'harbor-web',
      'harbor-api',
      'atlas-cli',
      'scratch',
    ]);
    expect(labels('   ', 4)).toEqual(['Overview', 'Repositories', 'Activity', 'harbor-web']);
  });

  it('puts a name that starts with what was typed before one that only contains it', () => {
    // "harbor" starts two repositories, and is a word inside one pull request and the detail of another.
    expect(labels('harbor')).toEqual([
      'harbor-web',
      'harbor-api',
      'Cache the tide tables',
      'Read the harbor chart',
    ]);
    expect(labels('act')).toEqual(['Activity']);
  });

  it('finds a repository by its owner or language, and a pull request by its number or author', () => {
    expect(labels('rowan')).toEqual(['atlas-cli', 'Read the harbor chart']);
    expect(labels('rust')).toEqual(['atlas-cli']);
    expect(labels('#412')).toEqual(['Cache the tide tables']);
    expect(labels('imani tide')).toEqual(['Cache the tide tables']);
  });

  it('needs every word typed, in any order and any case', () => {
    expect(labels('API Tidewater')).toEqual(['harbor-api']);
    expect(labels('harbor nothing')).toEqual([]);
  });

  it('puts a view before a repository and a repository before a pull request when they fit equally', () => {
    const tied = jumpsOf(
      [{ to: '/repos', label: 'Repositories' }],
      [{ id: 'rowan-vale/repo-notes', name: 'repo-notes', owner: 'rowan-vale', language: null }],
      [pull({ title: 'Repo list: sort by health' })],
    );
    expect(findJumps(tied, 'repo').map((jump) => jump.kind)).toEqual(['view', 'repo', 'pull']);
  });

  it('finds the list of shortcuts by what people call it, and stops at the limit', () => {
    expect(labels('keys')).toEqual(['Keyboard shortcuts']);
    expect(labels('help')).toEqual(['Keyboard shortcuts']);
    expect(labels('e', 3)).toHaveLength(3);
  });
});
