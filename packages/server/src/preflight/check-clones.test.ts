import type { LocalClone } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { saveClone } from '../git/clone-store.js';
import { createClonesChecker, DETECT_EVERY_MS, MAX_CHECKS_PER_PASS } from './check-clones.js';
import { CLEAN_REPORT, sampleReport } from './preflight.test-support.js';
import type { Exec, Ran } from './run.js';
import { listChecks, readStatus } from './store.js';

const START = Date.parse('2026-03-04T12:00:00.000Z');

const clone = (name: string, changes: Partial<LocalClone> = {}): LocalClone => ({
  path: `/code/${name}`,
  name,
  repoId: `rowan-vale/${name}`,
  hasRemote: true,
  branch: 'main',
  upstream: 'origin/main',
  ahead: 0,
  behind: 0,
  changed: 2,
  staged: 0,
  conflicted: 0,
  untracked: 0,
  stashes: 0,
  unpushedBranches: [],
  lastCommitAt: null,
  ownCommitAt: null,
  scannedAt: new Date(START).toISOString(),
  ...changes,
});

/** A machine with clones, a preflight that answers from a table, and a clock that can be moved. */
function setup(options: { installed?: boolean; enabled?: boolean; path?: string } = {}) {
  const db = openDatabase(':memory:');
  const world = {
    installed: options.installed ?? true,
    /** The fingerprint of each clone's work. Changing one is the user editing a file. */
    keys: new Map<string, string | null>(),
    reports: new Map<string, Ran>(),
    time: START,
    calls: [] as string[],
  };
  const exec: Exec = (program, args, { cwd }) => {
    world.calls.push(`${program} ${args.join(' ')}${cwd === undefined ? '' : ` in ${cwd}`}`);
    if (!world.installed) return Promise.resolve('missing');
    if (args[0] === '--version') return Promise.resolve({ code: 0, stdout: 'git-preflight 0.3.0' });
    return Promise.resolve(world.reports.get(cwd ?? '') ?? { code: 0, stdout: CLEAN_REPORT });
  };
  const check = createClonesChecker({
    db,
    config: { enabled: options.enabled ?? true, path: options.path ?? '' },
    now: () => new Date(world.time),
    exec,
    stateKey: (folder) =>
      Promise.resolve(world.keys.has(folder) ? (world.keys.get(folder) ?? null) : 'key-1'),
  });
  const add = (name: string, changes: Partial<LocalClone> = {}) => {
    saveClone(db, clone(name, changes));
    return `/code/${name}`;
  };
  const checksRun = () => world.calls.filter((call) => call.includes(' check ')).length;
  return { db, world, check, add, checksRun };
}

describe('the pass that checks clones with preflight', () => {
  it('checks a clone with uncommitted changes, and keeps what was found', async () => {
    const { db, world, check, add } = setup();
    const folder = add('harbor-api');
    world.reports.set(folder, { code: 1, stdout: sampleReport() });
    expect(await check()).toEqual({ checked: 1, changed: true });
    expect(world.calls).toEqual([
      'preflight --version',
      'preflight check --all --format json in /code/harbor-api',
    ]);
    expect(readStatus(db)).toEqual({ state: 'ready', version: '0.3.0' });
    const [stored] = listChecks(db);
    expect(stored).toMatchObject({
      clone: folder,
      stateKey: 'key-1',
      checkedAt: new Date(START).toISOString(),
      ok: true,
    });
    expect(stored?.findings.map((finding) => finding.rule)).toEqual([
      'PF001',
      'PF002',
      'PF003',
      'PF004',
      'PF007',
    ]);
  });

  it('leaves clean clones alone, and ones with only untracked files', async () => {
    const { check, add, checksRun, db } = setup();
    add('clean', { changed: 0 });
    add('untracked', { changed: 0, untracked: 4 });
    add('staged', { changed: 0, staged: 1 });
    expect(await check()).toEqual({ checked: 1, changed: true });
    expect(checksRun()).toBe(1);
    expect(listChecks(db).map((entry) => entry.clone)).toEqual(['/code/staged']);
  });

  it('runs again only when the uncommitted work changed', async () => {
    const { world, check, add, checksRun } = setup();
    const folder = add('harbor-api');
    await check();
    expect(await check()).toEqual({ checked: 0, changed: false });
    expect(await check()).toEqual({ checked: 0, changed: false });
    expect(checksRun()).toBe(1);

    world.keys.set(folder, 'key-2');
    expect(await check()).toEqual({ checked: 1, changed: true });
    expect(checksRun()).toBe(2);
  });

  it('checks one clone after another, a few per pass', async () => {
    const { check, add, checksRun, db } = setup();
    for (let index = 0; index < MAX_CHECKS_PER_PASS + 2; index++) add(`repo-${String(index)}`);
    expect(await check()).toEqual({ checked: MAX_CHECKS_PER_PASS, changed: true });
    expect(await check()).toEqual({ checked: 2, changed: true });
    expect(await check()).toEqual({ checked: 0, changed: false });
    expect(checksRun()).toBe(MAX_CHECKS_PER_PASS + 2);
    expect(listChecks(db)).toHaveLength(MAX_CHECKS_PER_PASS + 2);
  });

  it('forgets the findings of a clone that is clean again', async () => {
    const { db, world, check, add } = setup();
    const folder = add('harbor-api');
    world.reports.set(folder, { code: 1, stdout: sampleReport() });
    await check();
    expect(listChecks(db)).toHaveLength(1);
    add('harbor-api', { changed: 0 });
    expect(await check()).toEqual({ checked: 0, changed: true });
    expect(listChecks(db)).toEqual([]);
  });

  it('skips a clone git cannot describe, or that became clean since the scan', async () => {
    const { world, check, add, checksRun } = setup();
    world.keys.set(add('broken'), null);
    world.keys.set(add('just-committed'), '');
    // The only change is that preflight was found.
    expect(await check()).toEqual({ checked: 0, changed: true });
    expect(await check()).toEqual({ checked: 0, changed: false });
    expect(checksRun()).toBe(0);
  });

  it('keeps a failed check as one, and does not repeat it for the same work', async () => {
    const { db, world, check, add, checksRun } = setup();
    const folder = add('harbor-api');
    world.reports.set(folder, { code: 2, stdout: '' });
    await check();
    expect(listChecks(db)[0]).toMatchObject({ ok: false, findings: [] });
    await check();
    expect(checksRun()).toBe(1);
  });

  it('runs nothing when preflight is not installed, and looks for it again later', async () => {
    const { db, world, check, add } = setup({ installed: false });
    add('harbor-api');
    expect(await check()).toEqual({ checked: 0, changed: true });
    expect(readStatus(db)).toEqual({ state: 'not-installed', version: null });
    expect(await check()).toEqual({ checked: 0, changed: false });
    // Asked once: the answer is believed for a while.
    expect(world.calls).toEqual(['preflight --version']);

    world.installed = true;
    world.time += DETECT_EVERY_MS;
    expect(await check()).toEqual({ checked: 1, changed: true });
    expect(readStatus(db)).toEqual({ state: 'ready', version: '0.3.0' });
  });

  it('looks for preflight again at once when it disappears between two checks', async () => {
    const { db, world, check, add } = setup();
    add('harbor-api');
    await check();
    world.installed = false;
    world.keys.set('/code/harbor-api', 'key-2');
    await check();
    expect(listChecks(db)[0]).toMatchObject({ ok: false });
    await check();
    expect(readStatus(db).state).toBe('not-installed');
  });

  it('uses the program the configuration names', async () => {
    const { world, check, add } = setup({ path: '/opt/tools/preflight' });
    add('harbor-api');
    await check();
    expect(world.calls).toEqual([
      '/opt/tools/preflight --version',
      '/opt/tools/preflight check --all --format json in /code/harbor-api',
    ]);
  });

  it('runs nothing and keeps nothing when it is turned off', async () => {
    const on = setup();
    on.add('harbor-api');
    await on.check();
    const off = createClonesChecker({
      db: on.db,
      config: { enabled: false, path: '' },
      now: () => new Date(START),
      exec: () => Promise.reject(new Error('must not run')),
    });
    expect(await off()).toEqual({ checked: 0, changed: true });
    expect(listChecks(on.db)).toEqual([]);
    expect(readStatus(on.db)).toEqual({ state: 'off', version: null });
    expect(await off()).toEqual({ checked: 0, changed: false });
  });
});
