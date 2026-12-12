import type { Finding } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import {
  getCheck,
  listChecks,
  readStatus,
  removeChecksExcept,
  saveCheck,
  writeStatus,
  type StoredCheck,
} from './store.js';

const NOW = new Date('2026-03-04T12:00:00.000Z');
const finding: Finding = {
  rule: 'PF001',
  name: 'secret-token',
  severity: 'error',
  path: 'config/deploy.env',
  line: 3,
  message: 'AWS access key ID',
  fix: null,
  secret: true,
};
const check = (clone: string, changes: Partial<StoredCheck> = {}): StoredCheck => ({
  clone,
  stateKey: 'a'.repeat(64),
  checkedAt: NOW.toISOString(),
  ok: true,
  findings: [finding],
  ...changes,
});

describe('the cache of preflight’s checks', () => {
  it('keeps the latest check of each clone', () => {
    const db = openDatabase(':memory:');
    expect(getCheck(db, '/code/a')).toBeNull();
    saveCheck(db, check('/code/b'));
    saveCheck(db, check('/code/a'));
    expect(getCheck(db, '/code/a')).toEqual(check('/code/a'));
    saveCheck(db, check('/code/a', { stateKey: 'b'.repeat(64), ok: false, findings: [] }));
    expect(getCheck(db, '/code/a')).toMatchObject({
      stateKey: 'b'.repeat(64),
      ok: false,
      findings: [],
    });
    expect(listChecks(db).map((entry) => entry.clone)).toEqual(['/code/a', '/code/b']);
  });

  it('forgets the checks of clones that are clean or gone', () => {
    const db = openDatabase(':memory:');
    for (const clone of ['/code/a', '/code/b', '/code/c']) saveCheck(db, check(clone));
    expect(removeChecksExcept(db, ['/code/b', '/code/z'])).toBe(2);
    expect(listChecks(db).map((entry) => entry.clone)).toEqual(['/code/b']);
    expect(removeChecksExcept(db, ['/code/b'])).toBe(0);
    expect(removeChecksExcept(db, [])).toBe(1);
  });

  it('remembers whether preflight was found, and says when that changed', () => {
    const db = openDatabase(':memory:');
    expect(readStatus(db)).toEqual({ state: 'unknown', version: null });
    expect(writeStatus(db, { state: 'ready', version: '0.3.0' }, NOW)).toBe(true);
    expect(writeStatus(db, { state: 'ready', version: '0.3.0' }, NOW)).toBe(false);
    expect(readStatus(db)).toEqual({ state: 'ready', version: '0.3.0' });
    expect(writeStatus(db, { state: 'ready', version: '0.4.0' }, NOW)).toBe(true);
    expect(writeStatus(db, { state: 'not-installed', version: null }, NOW)).toBe(true);
    expect(readStatus(db)).toEqual({ state: 'not-installed', version: null });
  });
});
