import { describe, expect, it } from 'vitest';
import { parseBranches, unpushedBranches } from './parse-branches.js';

const line = (...fields: string[]) => fields.join('\0');
const DATE = '2026-03-09T11:22:33+01:00';

describe('parseBranches', () => {
  it('reads a branch that is level with its upstream', () => {
    expect(parseBranches(`${line('main', 'origin/main', '', DATE)}\n`)).toEqual([
      {
        name: 'main',
        upstream: 'origin/main',
        upstreamGone: false,
        ahead: 0,
        behind: 0,
        lastCommitAt: '2026-03-09T10:22:33.000Z',
      },
    ]);
  });

  it('reads ahead, behind and both', () => {
    const output = [
      line('a', 'origin/a', '[ahead 2]', DATE),
      line('b', 'origin/b', '[behind 14]', DATE),
      line('c', 'origin/c', '[ahead 3, behind 1]', DATE),
    ].join('\n');
    expect(parseBranches(output).map(({ name, ahead, behind }) => [name, ahead, behind])).toEqual([
      ['a', 2, 0],
      ['b', 0, 14],
      ['c', 3, 1],
    ]);
  });

  it('reads a branch that tracks nothing and one whose upstream is gone', () => {
    const output = [line('scratch', '', '', DATE), line('merged', 'origin/merged', '[gone]', DATE)];
    expect(parseBranches(output.join('\n'))).toMatchObject([
      { name: 'scratch', upstream: null, upstreamGone: false },
      { name: 'merged', upstream: 'origin/merged', upstreamGone: true, ahead: 0 },
    ]);
  });

  it('handles Windows line endings, blank lines and missing fields', () => {
    const output = `${line('main', 'origin/main', '', DATE)}\r\n\r\n${line('bare')}\r\n`;
    expect(parseBranches(output)).toMatchObject([
      { name: 'main', upstream: 'origin/main' },
      { name: 'bare', upstream: null, lastCommitAt: null },
    ]);
  });

  it('reads no branches from empty output', () => {
    expect(parseBranches('')).toEqual([]);
  });
});

describe('unpushedBranches', () => {
  const branches = parseBranches(
    [
      line('main', 'origin/main', '', DATE),
      line('feat/ahead', 'origin/feat/ahead', '[ahead 7]', DATE),
      line('feat/behind', 'origin/feat/behind', '[behind 2]', DATE),
      line('never-pushed', '', '', DATE),
      line('merged', 'origin/merged', '[gone]', DATE),
    ].join('\n'),
  );

  it('lists branches that are ahead or were never pushed', () => {
    expect(unpushedBranches(branches, true)).toEqual(['feat/ahead', 'never-pushed']);
  });

  it('lists nothing for a repository without a remote', () => {
    expect(unpushedBranches(branches, false)).toEqual([]);
  });
});
