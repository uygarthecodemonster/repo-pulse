import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import {
  conductorSyncStatus,
  FOREIGN_MANIFESTS_KEY,
  FOREIGN_MARKS_KEY,
  readConductorStatus,
  readForeignManifests,
  readStoredMeta,
  STATUS_KEY,
  writeForeignManifests,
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
      foreignManifests: 0,
      manifestContract: null,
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
    expect(readConductorStatus(db, ORIGIN)).toEqual({
      ...stored,
      foreignMarks: 3,
      foreignManifests: 0,
      manifestContract: null,
    });
    expect(conductorSyncStatus(db, ORIGIN)).toEqual({
      state: 'mismatch',
      readAt: '2026-12-12T13:59:00.000Z',
      theirContract: 2,
    });
  });

  it('gives the swarm files that speak another contract, except while Conductor is off', () => {
    const db = openDatabase(':memory:');
    writeStoredStatus(db, stored, NOW);
    const header = conductorSyncStatus(db, ORIGIN);
    expect(writeForeignManifests(db, { files: 2, contract: 2 }, NOW)).toBe(true);
    // Said in Settings only: the header stays as it was.
    expect(conductorSyncStatus(db, ORIGIN)).toEqual(header);
    expect(readConductorStatus(db, ORIGIN)).toMatchObject({
      foreignManifests: 2,
      manifestContract: 2,
    });
    expect(readConductorStatus(db, 'http://127.0.0.1:3001')).toMatchObject({
      state: 'connecting',
      foreignManifests: 2,
    });
    // Nothing is read while it is off: what was found before says nothing now.
    expect(readConductorStatus(db, '')).toMatchObject({
      foreignManifests: 0,
      manifestContract: null,
    });
  });

  it('does not take a status it cannot read as one', () => {
    const db = openDatabase(':memory:');
    writeSyncState(db, STATUS_KEY, { ...stored, state: 'on-fire' }, NOW);
    writeSyncState(db, FOREIGN_MARKS_KEY, -1, NOW);
    writeSyncState(db, FOREIGN_MANIFESTS_KEY, { files: -1, contract: 2 }, NOW);
    expect(readConductorStatus(db, ORIGIN)).toMatchObject({
      state: 'connecting',
      foreignMarks: 0,
      foreignManifests: 0,
      manifestContract: null,
    });
  });
});

describe('the swarm files that speak another contract', () => {
  it('are none until written, and are written only when they changed', () => {
    const db = openDatabase(':memory:');
    expect(readForeignManifests(db)).toEqual({ files: 0, contract: null });
    expect(writeForeignManifests(db, { files: 0, contract: null }, NOW)).toBe(false);
    expect(writeForeignManifests(db, { files: 3, contract: null }, NOW)).toBe(true);
    expect(writeForeignManifests(db, { files: 3, contract: null }, NOW)).toBe(false);
    expect(writeForeignManifests(db, { files: 3, contract: 2 }, NOW)).toBe(true);
    expect(readForeignManifests(db)).toEqual({ files: 3, contract: 2 });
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
