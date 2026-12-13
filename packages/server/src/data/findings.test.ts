import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { saveClone } from '../git/clone-store.js';
import { saveCheck, writeStatus } from '../preflight/store.js';
import { clone, cloneFindings, finding, NOW } from './data.test-support.js';
import { describeChecks, loadFindings, loadPreflight, secretsByRepo } from './findings.js';
import { loadNeeds } from './load-needs.js';

const check = (folder: string, findings = [finding()]) => ({
  clone: folder,
  stateKey: 'a'.repeat(64),
  checkedAt: NOW.toISOString(),
  ok: true,
  findings,
});

describe('describeChecks', () => {
  it('files each check under its clone’s repository, and leaves out folders that are no clone', () => {
    const found = describeChecks(
      [check('/code/atlas-cli'), check('/code/scratch'), check('/code/gone')],
      [
        clone({ path: '/code/atlas-cli' }),
        clone({ path: '/code/scratch', repoId: null, hasRemote: false }),
      ],
    );
    expect(found.map((entry) => [entry.clone, entry.repo])).toEqual([
      ['/code/atlas-cli', 'rowan-vale/atlas-cli'],
      ['/code/scratch', 'local:/code/scratch'],
    ]);
  });

  it('puts secrets first, then the most serious, then by file and line', () => {
    const [found] = describeChecks(
      [
        check('/code/atlas-cli', [
          finding({ rule: 'PF005', severity: 'warning', secret: false, path: 'b.py', line: 9 }),
          finding({ rule: 'PF006', severity: 'info', secret: false, path: 'a.py', line: 1 }),
          finding({ rule: 'PF004', severity: 'error', secret: false, path: 'b.py', line: 7 }),
          finding({ rule: 'PF004', severity: 'error', secret: false, path: 'b.py', line: 2 }),
          finding({ rule: 'PF007', severity: 'error', secret: false, path: 'a.bin', line: null }),
          finding({ rule: 'PF001', path: 'z.env', line: 1 }),
        ]),
      ],
      [clone({ path: '/code/atlas-cli' })],
    );
    expect(
      found?.findings.map((entry) => `${entry.rule} ${entry.path}:${String(entry.line)}`),
    ).toEqual([
      'PF001 z.env:1',
      'PF007 a.bin:null',
      'PF004 b.py:2',
      'PF004 b.py:7',
      'PF005 b.py:9',
      'PF006 a.py:1',
    ]);
  });
});

describe('secretsByRepo', () => {
  it('counts the secrets of each repository across its clones', () => {
    const counts = secretsByRepo([
      cloneFindings([finding(), finding({ secret: false })]),
      cloneFindings([finding(), finding()], { clone: '/code/atlas-cli-2' }),
      cloneFindings([finding({ secret: false })], { repo: 'rowan-vale/tinycron' }),
    ]);
    expect([...counts]).toEqual([['rowan-vale/atlas-cli', 3]]);
  });
});

describe('what the cache says about preflight', () => {
  it('is unknown and empty before the first pass', () => {
    const db = openDatabase(':memory:');
    expect(loadPreflight(db)).toEqual({ state: 'unknown', version: null, clones: [] });
    expect(loadFindings(db)).toEqual([]);
  });

  it('gives the findings everywhere, or in one repository', () => {
    const db = openDatabase(':memory:');
    writeStatus(db, { state: 'ready', version: '0.3.0' }, NOW);
    saveClone(db, clone({ path: '/code/atlas-cli' }));
    saveClone(
      db,
      clone({ path: '/code/tinycron', name: 'tinycron', repoId: 'rowan-vale/tinycron' }),
    );
    saveCheck(db, check('/code/atlas-cli'));
    saveCheck(db, check('/code/tinycron', []));
    expect(loadPreflight(db)).toMatchObject({ state: 'ready', version: '0.3.0' });
    expect(loadPreflight(db).clones.map((entry) => entry.repo)).toEqual([
      'rowan-vale/atlas-cli',
      'rowan-vale/tinycron',
    ]);
    expect(loadPreflight(db, 'rowan-vale/tinycron').clones).toEqual([
      {
        clone: '/code/tinycron',
        repo: 'rowan-vale/tinycron',
        checkedAt: NOW.toISOString(),
        ok: true,
        findings: [],
      },
    ]);
  });

  it('makes a secret the first thing that needs the user', () => {
    const db = openDatabase(':memory:');
    saveClone(db, clone({ path: '/code/atlas-cli', conflicted: 1 }));
    saveCheck(db, check('/code/atlas-cli'));
    const needs = loadNeeds(db, NOW, 'UTC');
    expect(needs[0]).toMatchObject({
      kind: 'secret',
      urgency: 'now',
      repo: 'rowan-vale/atlas-cli',
      title: 'Secret in config/deploy.env',
    });
    expect(needs.length).toBeGreaterThan(1);
  });
});
