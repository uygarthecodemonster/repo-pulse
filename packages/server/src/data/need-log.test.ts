import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listCleared, recordNeeds, removeClearedBefore } from './need-log.js';

const at = (hour: number) => new Date(Date.UTC(2026, 2, 9, hour));
const need = (id: string, title = 'A title'): NeedItem => ({
  id,
  kind: 'conflict',
  urgency: 'soon',
  repo: 'a/b',
  title,
  evidence: '',
  risk: '',
  since: at(0).toISOString(),
  primary: { label: '', method: 'link', target: '' },
  more: [],
});

describe('recordNeeds', () => {
  it('reports what is new and what was cleared since the last look', () => {
    const db = openDatabase(':memory:');
    const first = recordNeeds(db, [need('a'), need('b')], at(1));
    expect(first.appeared.map((item) => item.id)).toEqual(['a', 'b']);
    expect(first.cleared).toEqual([]);

    expect(recordNeeds(db, [need('a'), need('b')], at(2))).toEqual({ appeared: [], cleared: [] });

    const third = recordNeeds(db, [need('b'), need('c')], at(3));
    expect(third.appeared.map((item) => item.id)).toEqual(['c']);
    expect(third.cleared).toEqual(['a']);
  });

  it('remembers what was cleared, newest first', () => {
    const db = openDatabase(':memory:');
    recordNeeds(db, [need('a', 'First'), need('b', 'Second')], at(1));
    recordNeeds(db, [need('b', 'Second')], at(2));
    recordNeeds(db, [], at(3));
    expect(listCleared(db, at(0))).toEqual([
      { id: 'b', kind: 'conflict', repo: 'a/b', title: 'Second', clearedAt: at(3).toISOString() },
      { id: 'a', kind: 'conflict', repo: 'a/b', title: 'First', clearedAt: at(2).toISOString() },
    ]);
    expect(listCleared(db, at(3)).map((item) => item.id)).toEqual(['b']);
  });

  it('counts something that comes back as new, and no longer as cleared', () => {
    const db = openDatabase(':memory:');
    recordNeeds(db, [need('a')], at(1));
    recordNeeds(db, [], at(2));
    const back = recordNeeds(db, [need('a', 'Renamed')], at(3));
    expect(back.appeared.map((item) => item.id)).toEqual(['a']);
    expect(listCleared(db, at(0))).toEqual([]);
    recordNeeds(db, [], at(4));
    expect(listCleared(db, at(0))).toMatchObject([{ title: 'Renamed' }]);
  });

  it('forgets what was cleared long ago, and never what is still open', () => {
    const db = openDatabase(':memory:');
    recordNeeds(db, [need('a'), need('b')], at(1));
    recordNeeds(db, [need('b')], at(2));
    removeClearedBefore(db, at(5));
    expect(listCleared(db, at(0))).toEqual([]);
    expect(recordNeeds(db, [need('b')], at(6))).toEqual({ appeared: [], cleared: [] });
  });
});
