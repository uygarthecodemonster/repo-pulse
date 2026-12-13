import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import {
  conductorSyncStatus,
  FOREIGN_MARKS_KEY,
  readConductorStatus,
  readStoredMeta,
  STATUS_KEY,
  writeStoredMeta,
  writeStoredStatus,
  type StoredStatus,
} from './status.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const ORIGIN = 'http://127.0.0.1:3000';

const stored: StoredStatus = {
  url: ORIGIN,
  state: 'mismatch',
  readAt: '2026-12-12T13:59:00.000Z',
  theirContract: 2,
  tokenFrom: 'store',
  onHold: true,
  killed: false,
};

describe('readConductorStatus', () => {
  it('says off, and nothing else, when no address is set', () => {
    const db = openDatabase(':memory:');
    writeStoredStatus(db, stored, NOW);
    expect(readConductorStatus(db, '')).toEqual({
      state: 'off',
      url: null,
      readAt: null,
      theirContract: null,
      tokenFrom: 'none',
      onHold: false,
      killed: false,
      foreignMarks: 0,
    });
    expect(conductorSyncStatus(db, '')).toBeNull();
  });

  it('says connecting until the address set has been read', () => {
    const db = openDatabase(':memory:');
    expect(readConductorStatus(db, ORIGIN)).toMatchObject({ state: 'connecting', url: ORIGIN });
    // What was read at another address says nothing of this one.
    writeStoredStatus(db, { ...stored, url: 'http://127.0.0.1:3001' }, NOW);
    expect(readConductorStatus(db, ORIGIN)).toMatchObject({
      state: 'connecting',
      readAt: null,
      onHold: false,
    });
  });

  it('gives what the sync task left, with the sessions marked with another contract', () => {
    const db = openDatabase(':memory:');
    writeStoredStatus(db, stored, NOW);
    writeSyncState(db, FOREIGN_MARKS_KEY, 3, NOW);
    expect(readConductorStatus(db, ORIGIN)).toEqual({ ...stored, foreignMarks: 3 });
    expect(conductorSyncStatus(db, ORIGIN)).toEqual({
      state: 'mismatch',
      readAt: '2026-12-12T13:59:00.000Z',
      theirContract: 2,
    });
  });

  it('does not take a status it cannot read as one', () => {
    const db = openDatabase(':memory:');
    writeSyncState(db, STATUS_KEY, { ...stored, state: 'on-fire' }, NOW);
    writeSyncState(db, FOREIGN_MARKS_KEY, -1, NOW);
    expect(readConductorStatus(db, ORIGIN)).toMatchObject({ state: 'connecting', foreignMarks: 0 });
  });
});

describe('the stored meta', () => {
  it('is nothing until written, and is written only when it changed', () => {
    const db = openDatabase(':memory:');
    expect(readStoredMeta(db)).toEqual({ budgets: [], usage: [], waiting: null });
    const meta = {
      budgets: [{ name: 'spendUsd' as const, used: 4.2, limit: 25, estimated: true }],
      usage: [{ name: 'Claude plan', usedShare: 0.62, resetsAt: '2026-12-12T16:00:00.000Z' }],
      waiting: 2,
    };
    expect(writeStoredMeta(db, meta, NOW)).toBe(true);
    expect(writeStoredMeta(db, meta, NOW)).toBe(false);
    expect(readStoredMeta(db)).toEqual(meta);
    expect(writeStoredMeta(db, { ...meta, waiting: 3 }, NOW)).toBe(true);
  });
});
