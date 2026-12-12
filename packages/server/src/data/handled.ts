import type { HandledNeed, NeedItem } from '@repo-pulse/shared';
import type { ItemState } from '../db/item-state.js';

/**
 * Splits what needs the user into what is shown and what the user has put
 * away. A snoozed item comes back when its snooze ends, and both a snoozed
 * and a dismissed item come back when something new happens to them, which
 * shows as the item needing the user since a later time than the choice.
 */
export function splitHandled(
  needs: readonly NeedItem[],
  states: readonly ItemState[],
  now: Date,
): { shown: NeedItem[]; hidden: HandledNeed[] } {
  const byId = new Map(states.map((state) => [state.itemId, state]));
  const shown: NeedItem[] = [];
  const hidden: HandledNeed[] = [];
  for (const need of needs) {
    const state = byId.get(need.id);
    const stillHandled =
      state !== undefined &&
      need.since <= state.createdAt &&
      (state.until === null || now.toISOString() < state.until);
    if (stillHandled) hidden.push({ need, state: state.state, until: state.until });
    else shown.push(need);
  }
  return { shown, hidden };
}
