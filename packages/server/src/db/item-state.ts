import type { DatabaseSync } from 'node:sqlite';
import { text, type Row } from './rows.js';

/** What the user did with something that needed them. */
export interface ItemState {
  itemId: string;
  state: 'snoozed' | 'dismissed';
  /** For a snooze: when it ends. */
  until: string | null;
  /** When the user did it. Activity after this brings the item back. */
  createdAt: string;
}

/** Snoozes an item until a time, or dismisses it when `until` is null. */
export function setItemState(
  db: DatabaseSync,
  itemId: string,
  until: Date | null,
  now: Date,
): void {
  db.prepare(
    `INSERT OR REPLACE INTO item_state (item_id, state, until, created_at) VALUES (?, ?, ?, ?)`,
  ).run(
    itemId,
    until === null ? 'dismissed' : 'snoozed',
    until?.toISOString() ?? null,
    now.toISOString(),
  );
}

/** Undoes a snooze or a dismissal. Returns false when there was none. */
export function clearItemState(db: DatabaseSync, itemId: string): boolean {
  return Number(db.prepare('DELETE FROM item_state WHERE item_id = ?').run(itemId).changes) > 0;
}

export function listItemStates(db: DatabaseSync): ItemState[] {
  return db
    .prepare('SELECT * FROM item_state ORDER BY item_id')
    .all()
    .map((row: Row) => ({
      itemId: text(row, 'item_id') ?? '',
      state: text(row, 'state') === 'snoozed' ? 'snoozed' : 'dismissed',
      until: text(row, 'until'),
      createdAt: text(row, 'created_at') ?? '',
    }));
}
