import { describe, expect, it } from 'vitest';
import { clearItemState, listItemStates, setItemState } from './item-state.js';
import { openDatabase } from './open.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const LATER = new Date('2026-03-10T08:00:00.000Z');

describe('item states', () => {
  it('snoozes until a time, and dismisses without one', () => {
    const db = openDatabase(':memory:');
    setItemState(db, 'b', LATER, NOW);
    setItemState(db, 'a', null, NOW);
    expect(listItemStates(db)).toEqual([
      { itemId: 'a', state: 'dismissed', until: null, createdAt: NOW.toISOString() },
      { itemId: 'b', state: 'snoozed', until: LATER.toISOString(), createdAt: NOW.toISOString() },
    ]);
  });

  it('replaces an earlier choice, and can be undone', () => {
    const db = openDatabase(':memory:');
    setItemState(db, 'a', LATER, NOW);
    setItemState(db, 'a', null, LATER);
    expect(listItemStates(db)).toMatchObject([
      { state: 'dismissed', createdAt: LATER.toISOString() },
    ]);
    expect(clearItemState(db, 'a')).toBe(true);
    expect(clearItemState(db, 'a')).toBe(false);
    expect(listItemStates(db)).toEqual([]);
  });
});
