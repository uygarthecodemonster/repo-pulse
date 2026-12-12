import { describe, expect, it } from 'vitest';
import { parseStatus } from './parse-status.js';

/** Joins entries the way `-z` does: each one ends with NUL. */
const z = (...entries: string[]) => entries.map((entry) => `${entry}\0`).join('');

const OID = '3f786850e387550fdab836ed7e6dc881de23001b';
const ZERO = '0000000000000000000000000000000000000000';
const changedEntry = (xy: string, file: string) =>
  `1 ${xy} N... 100644 100644 100644 ${OID} ${OID} ${file}`;

describe('parseStatus', () => {
  it('reads a clean branch that is level with its upstream', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +0 -0',
    );
    expect(parseStatus(output)).toEqual({
      branch: 'main',
      oid: OID,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: 0,
      staged: 0,
      conflicted: 0,
      untracked: 0,
    });
  });

  it('reads how far ahead and behind the branch is', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head feat/csv-import',
      '# branch.upstream origin/feat/csv-import',
      '# branch.ab +7 -12',
    );
    expect(parseStatus(output)).toMatchObject({
      branch: 'feat/csv-import',
      upstream: 'origin/feat/csv-import',
      ahead: 7,
      behind: 12,
    });
  });

  it('has no ahead or behind without an upstream', () => {
    const output = z(`# branch.oid ${OID}`, '# branch.head scratch');
    expect(parseStatus(output)).toMatchObject({ upstream: null, ahead: null, behind: null });
  });

  it('has no ahead or behind when the upstream branch is gone', () => {
    const output = z(`# branch.oid ${OID}`, '# branch.head old', '# branch.upstream origin/old');
    expect(parseStatus(output)).toMatchObject({
      upstream: 'origin/old',
      ahead: null,
      behind: null,
    });
  });

  it('reads a detached HEAD', () => {
    const output = z(`# branch.oid ${OID}`, '# branch.head (detached)');
    expect(parseStatus(output)).toMatchObject({ branch: null, oid: OID });
  });

  it('reads a repository with no commits yet', () => {
    const output = z('# branch.oid (initial)', '# branch.head main', '? README.md');
    expect(parseStatus(output)).toMatchObject({ branch: 'main', oid: null, untracked: 1 });
  });

  it('counts changed, staged, conflicted and untracked files', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head main',
      changedEntry('.M', 'src/app.ts'),
      changedEntry('M.', 'src/staged.ts'),
      changedEntry('MM', 'src/both.ts'),
      changedEntry('A.', 'src/new.ts'),
      changedEntry('.D', 'src/gone.ts'),
      `u UU N... 100644 100644 100644 100644 ${OID} ${OID} ${OID} src/conflict.ts`,
      '? notes.txt',
      '? tmp/',
      '! node_modules/',
    );
    expect(parseStatus(output)).toMatchObject({
      changed: 6,
      staged: 3,
      conflicted: 1,
      untracked: 2,
    });
  });

  it('counts a rename once and skips the path it came from', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head main',
      `2 R. N... 100644 100644 100644 ${OID} ${OID} R100 new name.ts`,
      '? looks like an entry.ts',
      changedEntry('.M', 'after.ts'),
    );
    // The entry after the rename is the old path, even though it starts like an untracked file.
    expect(parseStatus(output)).toMatchObject({ changed: 2, staged: 1, untracked: 0 });
  });

  it('is not confused by spaces, quotes, line breaks or Windows separators in a path', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head main',
      changedEntry('.M', 'docs/my notes "final".md'),
      changedEntry('.M', 'odd\nname\r\n.txt'),
      '? src\\legacy\\único.ts',
      '? # branch.head not-a-header',
    );
    expect(parseStatus(output)).toMatchObject({ branch: 'main', changed: 2, untracked: 2 });
  });

  it('keeps a branch name with punctuation intact', () => {
    const output = z(`# branch.oid ${OID}`, '# branch.head feat/a+b_c.d', `# branch.ab +1 -0`);
    expect(parseStatus(output)).toMatchObject({ branch: 'feat/a+b_c.d', ahead: 1, behind: 0 });
  });

  it('ignores headers and entries it does not know', () => {
    const output = z(
      `# branch.oid ${OID}`,
      '# branch.head main',
      '# branch.ab not numbers',
      '# stash 3',
      `9 future entry ${ZERO}`,
      changedEntry('.M', 'a.ts'),
    );
    expect(parseStatus(output)).toMatchObject({ ahead: null, behind: null, changed: 1 });
  });

  it('reads nothing from empty output', () => {
    expect(parseStatus('')).toMatchObject({ branch: null, oid: null, changed: 0, untracked: 0 });
  });
});
