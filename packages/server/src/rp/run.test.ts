import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { databaseFile } from '../db/open.js';
import { dir, json, NOW, rp, useCaches } from './rp.test-support.js';
import { RP_USAGE } from './run.js';
import type { Summary, UnpushedClone } from './views.js';

useCaches();

describe('rp', () => {
  it('says in one line what needs you, what is unpushed and where CI is failing', async () => {
    const run = await rp([]);
    expect(run.code).toBe(0);
    expect(run.lines).toEqual(['14 need you · 2 repos with unpushed work · CI failing in 2']);
  });

  it('gives the same as numbers for a script', async () => {
    expect(json(await rp(['--json'])) as Summary).toEqual({
      needs: 14,
      now: 4,
      unpushedRepos: 2,
      failingCiRepos: 2,
      lastSyncAt: NOW.toISOString(),
    });
  });

  it('says how old the data is once it is old', async () => {
    const later = new Date(NOW.getTime() + 3 * 60 * 60_000);
    const run = await rp([], 'demo', { now: () => later });
    expect(run.lines[1]).toBe(
      'Last synced 3h ago. Is repo-pulse running? Check: repo-pulse status',
    );
  });

  it('prints nothing for a new terminal when nothing needs you, and the line when something does', async () => {
    expect((await rp(['--if-needed'], 'empty')).lines).toEqual([]);
    expect((await rp([], 'empty')).lines[0]).toBe('Nothing needs you.');
    expect((await rp(['--if-needed'])).lines).toHaveLength(1);
  });

  it('never writes colour codes into JSON', async () => {
    const run = await rp(['needs', '--json'], 'demo', { color: true });
    expect(run.lines.join('')).not.toContain('\u001b');
    expect((await rp(['needs'], 'demo', { color: true })).lines.join('')).toContain(
      '\u001b[31mNow',
    );
  });
});

describe('rp needs', () => {
  it('lists everything that needs you, the most urgent first', async () => {
    const run = await rp(['needs']);
    expect(run.lines).toHaveLength(15);
    expect(run.lines[0]).toMatch(/^When\s+Repository\s+What\s+For\s+Next step$/);
    // A secret comes before everything else, then a waiting agent.
    expect(run.lines[1]).toMatch(
      /^Now\s+rowan-vale\/homelab\s+Secret in ansible\/group_vars\/all\.yml/,
    );
    expect(run.lines[2]).toMatch(/^Now\s+tidewater\/harbor-api\s+Agent waiting in harbor-api/);
    expect(run.lines[3]).toMatch(/^Now\s+tidewater\/harbor-web\s+Migrate checkout form/);
    expect(run.lines.at(-1)).toMatch(/^Later /);
    const needs = json(await rp(['needs', '--json'])) as NeedItem[];
    expect(needs).toHaveLength(14);
    expect(needs.slice(0, 2).map((need) => need.kind)).toEqual(['secret', 'agent-waiting']);
    expect(needs[2]?.primary.target).toMatch(/^https:\/\/github\.com\//);
  });
});

describe('rp ci and rp unpushed', () => {
  it('lists the failing builds', async () => {
    const run = await rp(['ci']);
    expect(run.lines).toHaveLength(3);
    expect(run.lines.join('\n')).toContain('CI failing on main');
    expect((json(await rp(['ci', '--json'])) as NeedItem[]).map((need) => need.kind)).toEqual([
      'checks-failing',
      'ci-failing',
    ]);
  });

  it('lists the work that is only on this machine', async () => {
    const run = await rp(['unpushed']);
    expect(run.lines).toHaveLength(3);
    expect(run.lines[0]).toMatch(
      /^Repository\s+Branch\s+Ahead\s+Only here\s+Uncommitted\s+For\s+Folder$/,
    );
    const clones = json(await rp(['unpushed', '--json'])) as UnpushedClone[];
    expect(clones.map((clone) => clone.repo)).toEqual([
      'rowan-vale/ledger-lite',
      'rowan-vale/notes-engine',
    ]);
  });

  it('says so when there is none', async () => {
    expect((await rp(['ci'], 'empty')).lines).toEqual(['No failing CI.']);
    expect((await rp(['unpushed'], 'empty')).lines).toEqual([
      'Everything committed here is pushed.',
    ]);
  });
});

describe('rp open', () => {
  it('opens the dashboard without reading the cache', async () => {
    expect(await rp(['open'], 'nowhere')).toMatchObject({ code: 0, opened: ['/'] });
  });
});

describe('rp and the cache', () => {
  it('says how to start repo-pulse when it has never run, and creates nothing', async () => {
    const run = await rp([], 'nowhere');
    expect(run.code).toBe(1);
    expect(run.errors).toEqual([
      'repo-pulse has not run on this machine yet. Start it with: repo-pulse start',
    ]);
    expect(
      () => new DatabaseSync(databaseFile(path.join(dir, 'nowhere')), { readOnly: true }),
    ).toThrow();
  });

  it('shows the commands, and points to them for what it does not know', async () => {
    expect((await rp(['help'])).lines).toEqual([RP_USAGE]);
    expect((await rp(['--help'], 'nowhere')).lines).toEqual([RP_USAGE]);
    expect(await rp(['frobnicate'])).toMatchObject({
      code: 2,
      errors: ['"frobnicate" is not an rp command.', 'Run "rp help" to see the commands.'],
    });
    const unknown = await rp(['--loud']);
    expect(unknown.code).toBe(2);
    expect(unknown.errors.at(-1)).toBe('Run "rp help" to see the commands.');
  });
});
