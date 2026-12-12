import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fakeIo } from '../cli/cli.test-support.js';
import { runCli } from '../cli/main.js';
import { databaseFile, openDatabase } from '../db/open.js';
import { LAST_SYNC_KEY, writeSyncState } from '../db/sync-state.js';
import { listClones } from '../git/clone-store.js';
import { dir, NOW, useCaches } from './rp.test-support.js';
import { folderOf, runStatusline, type StatuslineIo } from './statusline.js';

useCaches();

async function statusline(cache: string, changes: Partial<StatuslineIo> = {}) {
  const lines: string[] = [];
  const code = await runStatusline({
    out: (line) => lines.push(line),
    environment: {
      env: { REPO_PULSE_DATA_DIR: path.join(dir, cache) },
      platform: process.platform,
      homeDir: dir,
      readFile: () => null,
    },
    now: () => NOW,
    input: () => Promise.resolve(null),
    cwd: '/somewhere/else',
    color: false,
    timeZone: 'UTC',
    ...changes,
  });
  return { code, lines };
}

/** What Claude Code hands a status line, with the folder it works in. */
const from = (folder: string) => () =>
  Promise.resolve(
    JSON.stringify({
      session_id: 'x',
      cwd: folder,
      workspace: { current_dir: folder },
      model: { id: 'm' },
    }),
  );

function demoClones() {
  const db = openDatabase(databaseFile(path.join(dir, 'demo')));
  const clones = listClones(db);
  db.close();
  return clones;
}

describe('repo-pulse statusline', () => {
  it('prints one line about the repository the session works in', async () => {
    const clone = demoClones().find((entry) => (entry.ahead ?? 0) > 0 && entry.repoId !== null);
    if (clone === undefined) throw new Error('the demo has no clone that is ahead');
    const { code, lines } = await statusline('demo', {
      input: from(path.join(clone.path, 'src', 'deep')),
    });
    expect(code).toBe(0);
    expect(lines).toHaveLength(1);
    const parts = (lines[0] ?? '').split(' · ');
    expect(parts[0]).toBe(clone.repoId);
    expect(parts[1]).toMatch(/^health \d+$/);
    expect(parts[2]).toContain(`${clone.branch ?? ''} ↑${String(clone.ahead)}`);
    expect(parts.at(-1)).toMatch(/^(\d+ needs? you here|nothing needs you here), \d+ elsewhere$/);
  });

  it('says how much needs the user anywhere when the folder is no known repository', async () => {
    expect((await statusline('demo')).lines).toEqual(['repo-pulse · 12 need you']);
    expect((await statusline('demo', { input: from('/tmp/scratch') })).lines).toEqual([
      'repo-pulse · 12 need you',
    ]);
    expect((await statusline('empty')).lines).toEqual(['repo-pulse · nothing needs you']);
  });

  it('names the state of CI, and says when the data is old', async () => {
    const lines = await Promise.all(
      demoClones().map(
        async (clone) => (await statusline('demo', { cwd: clone.path })).lines[0] ?? '',
      ),
    );
    expect(lines.some((line) => / · CI (failing|passing|running) · /.test(line))).toBe(true);
    expect(lines.some((line) => /\d+ uncommitted/.test(line))).toBe(true);
    expect(lines.every((line) => !line.includes('synced'))).toBe(true);

    const later = new Date(NOW.getTime() + 3 * 3_600_000);
    const old = await statusline('demo', { now: () => later });
    expect(old.lines[0]).toMatch(/ · synced 3h ago$/);
  });

  it('paints the count by how urgent it is, and nothing else but the name', async () => {
    const { lines } = await statusline('demo', { color: true });
    expect(lines[0]).toContain('\u001b[1mrepo-pulse\u001b[22m');
    expect(lines[0]).toContain('\u001b[31m12 need you\u001b[39m');
  });

  it('ends with success and one quiet line when there is nothing to read', async () => {
    expect(await statusline('nowhere')).toEqual({ code: 0, lines: ['repo-pulse has not run yet'] });
    const failing = await statusline('demo', { input: () => Promise.reject(new Error('closed')) });
    expect(failing).toEqual({ code: 0, lines: ['repo-pulse could not read its cache'] });
  });

  it('is a command of repo-pulse', async () => {
    const io = fakeIo({ env: { REPO_PULSE_DATA_DIR: path.join(dir, 'empty') }, now: NOW });
    const fresh = openDatabase(databaseFile(path.join(dir, 'empty')));
    writeSyncState(fresh, LAST_SYNC_KEY, NOW.toISOString(), NOW);
    fresh.close();
    expect(await runCli(['statusline'], io)).toBe(0);
    expect(io.lines).toEqual(['repo-pulse · nothing needs you']);
    await io.remove();
  });
});

describe('folderOf', () => {
  it('takes the folder Claude Code names, or else the one the command was started in', () => {
    expect(folderOf(JSON.stringify({ workspace: { current_dir: '/a' }, cwd: '/b' }), '/c')).toBe(
      '/a',
    );
    expect(folderOf(JSON.stringify({ cwd: '/b' }), '/c')).toBe('/b');
    expect(folderOf(JSON.stringify({ workspace: { current_dir: 7 } }), '/c')).toBe('/c');
    expect(folderOf('{}', '/c')).toBe('/c');
    expect(folderOf('not json', '/c')).toBe('/c');
    expect(folderOf(null, '/c')).toBe('/c');
  });
});
