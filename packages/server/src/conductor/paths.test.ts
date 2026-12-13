import { describe, expect, it } from 'vitest';
import { markOfFolder } from './paths.js';

const POSIX = '/home/rowan/.conductor';
const WINDOWS = 'C:\\Users\\rowan\\.conductor';

describe('markOfFolder', () => {
  it('reads the project, the mission and the agent from a worktree’s path', () => {
    const mark = { mission: 'm-7f3a', agentName: 'adapter-refunds', slug: 'ledger-api' };
    expect(markOfFolder(POSIX, `${POSIX}/worktrees/ledger-api/m-7f3a/adapter-refunds`)).toEqual(
      mark,
    );
    // A folder inside the worktree, and a slash at the end.
    expect(
      markOfFolder(POSIX, `${POSIX}/worktrees/ledger-api/m-7f3a/adapter-refunds/src/`),
    ).toEqual(mark);
    expect(
      markOfFolder(`${POSIX}/`, `${POSIX}/worktrees/ledger-api/m-7f3a/adapter-refunds`),
    ).toEqual(mark);
  });

  it('reads either kind of slash, and Windows paths whatever their case', () => {
    const mark = { mission: 'M-7F3a', agentName: 'lead', slug: 'Ledger-Api' };
    expect(markOfFolder(WINDOWS, `${WINDOWS}\\worktrees\\Ledger-Api\\M-7F3a\\lead`)).toEqual(mark);
    expect(
      markOfFolder(WINDOWS, 'c:/users/ROWAN/.Conductor/worktrees/Ledger-Api/M-7F3a/lead'),
    ).toEqual(mark);
    expect(
      markOfFolder('C:/Users/rowan/.conductor', `${WINDOWS}\\worktrees\\Ledger-Api\\M-7F3a\\lead`),
    ).toEqual(mark);
    // Case is a folder's own elsewhere.
    expect(
      markOfFolder(POSIX, '/home/Rowan/.conductor/worktrees/ledger-api/m-7f3a/lead'),
    ).toBeNull();
  });

  it('says nothing of a folder that is not one of Conductor’s worktrees', () => {
    for (const cwd of [
      '/home/rowan/code/ledger-api',
      POSIX,
      `${POSIX}/worktrees`,
      `${POSIX}/worktrees/ledger-api`,
      `${POSIX}/worktrees/ledger-api/m-7f3a`,
      `${POSIX}/missions/m-7f3a/lead`,
      `${POSIX}-other/worktrees/ledger-api/m-7f3a/lead`,
      `${POSIX}/worktrees/../m-7f3a/lead`,
      `${POSIX}/worktrees/ledger-api/m 7f3a/lead`,
      `${POSIX}/worktrees/ledger-api/${'m'.repeat(65)}/lead`,
      '',
    ]) {
      expect(markOfFolder(POSIX, cwd), cwd).toBeNull();
    }
    expect(markOfFolder('', '/worktrees/ledger-api/m-7f3a/lead')).toBeNull();
  });

  it('keeps the mission when the agent’s part is not an agent’s name', () => {
    expect(markOfFolder(POSIX, `${POSIX}/worktrees/ledger-api/m-7f3a/Not An Agent`)).toEqual({
      mission: 'm-7f3a',
      agentName: null,
      slug: 'ledger-api',
    });
  });
});
