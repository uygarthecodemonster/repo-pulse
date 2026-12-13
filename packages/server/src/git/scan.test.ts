import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanForClones } from './scan.js';

describe('scanForClones', () => {
  let root: string;
  const at = (...parts: string[]) => path.join(root, ...parts);
  const repo = (...parts: string[]) => mkdirSync(at(...parts, '.git'), { recursive: true });

  beforeAll(() => {
    root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-scan-')));
    repo('projects', 'atlas-cli');
    repo('projects', 'tidewater', 'harbor-api');
    repo('projects', 'tidewater', 'harbor-api', 'vendor', 'nested-clone');
    repo('projects', 'a', 'b', 'c', 'deep');
    repo('projects', 'node_modules', 'some-package');
    repo('projects', '.cache', 'hidden-clone');
    repo('other', 'tinycron');
    // Conductor's home, not hidden here, with an agent's worktree of a mission.
    repo('projects', 'crew-home', 'worktrees', 'harbor-api', 'm-42', 'lead');
    // A linked worktree has a .git file, not a folder.
    mkdirSync(at('projects', 'atlas-cli-worktree'));
    writeFileSync(at('projects', 'atlas-cli-worktree', '.git'), 'gitdir: elsewhere\n');
    mkdirSync(at('projects', 'not-a-repo', 'src'), { recursive: true });
    writeFileSync(at('projects', 'a-file.txt'), '');
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('finds repositories and worktrees, and stops at each one', async () => {
    const { clones, missingRoots } = await scanForClones([at('projects')], 4);
    expect(clones).toEqual([
      at('projects', 'a', 'b', 'c', 'deep'),
      at('projects', 'atlas-cli'),
      at('projects', 'atlas-cli-worktree'),
      at('projects', 'tidewater', 'harbor-api'),
    ]);
    expect(missingRoots).toEqual([]);
  });

  it('looks no deeper than it is told to', async () => {
    expect((await scanForClones([at('projects')], 1)).clones).toEqual([
      at('projects', 'atlas-cli'),
      at('projects', 'atlas-cli-worktree'),
    ]);
    expect((await scanForClones([at('projects')], 0)).clones).toEqual([]);
  });

  it('accepts a root that is itself a repository', async () => {
    expect((await scanForClones([at('other', 'tinycron')], 0)).clones).toEqual([
      at('other', 'tinycron'),
    ]);
  });

  it('reports each repository once when roots overlap', async () => {
    const { clones } = await scanForClones(
      [at('projects'), at('projects', 'tidewater'), at('other')],
      2,
    );
    expect(clones).toEqual([
      at('other', 'tinycron'),
      at('projects', 'atlas-cli'),
      at('projects', 'atlas-cli-worktree'),
      at('projects', 'tidewater', 'harbor-api'),
    ]);
  });

  it('skips roots that are missing or are files, and says which', async () => {
    const { clones, missingRoots } = await scanForClones(
      [at('nowhere'), at('projects', 'a-file.txt'), at('other')],
      2,
    );
    expect(clones).toEqual([at('other', 'tinycron')]);
    expect(missingRoots).toEqual([at('nowhere'), at('projects', 'a-file.txt')]);
  });

  it('never looks inside a folder it is told to skip, nor at a root inside one', async () => {
    const home = at('projects', 'crew-home');
    expect((await scanForClones([at('projects')], 8)).clones).toContain(
      at('projects', 'crew-home', 'worktrees', 'harbor-api', 'm-42', 'lead'),
    );
    const { clones, missingRoots } = await scanForClones(
      [at('projects'), path.join(home, 'worktrees')],
      8,
      [home, at('nowhere')],
    );
    expect(clones).toEqual([
      at('projects', 'a', 'b', 'c', 'deep'),
      at('projects', 'atlas-cli'),
      at('projects', 'atlas-cli-worktree'),
      at('projects', 'tidewater', 'harbor-api'),
    ]);
    expect(missingRoots).toEqual([]);
  });

  it('does not follow a link, so a loop cannot trap it', async () => {
    const looped = at('looped');
    mkdirSync(path.join(looped, 'inner'), { recursive: true });
    try {
      symlinkSync(looped, path.join(looped, 'inner', 'back'), 'junction');
    } catch {
      return; // Links cannot be created here; nothing to check.
    }
    expect((await scanForClones([looped], 8)).clones).toEqual([]);
  });
});
