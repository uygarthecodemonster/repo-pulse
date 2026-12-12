import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import type { ItemState } from '../db/item-state.js';
import { daysAgo, NOW } from './data.test-support.js';
import { splitHandled } from './handled.js';

const need = (id: string, since: string): NeedItem => ({
  id,
  kind: 'stale-pr',
  urgency: 'later',
  repo: 'a/b',
  title: '',
  evidence: '',
  risk: '',
  since,
  primary: { label: '', method: 'link', target: '' },
  more: [],
});
const state = (itemId: string, createdAt: string, until: string | null = null): ItemState => ({
  itemId,
  state: until === null ? 'dismissed' : 'snoozed',
  until,
  createdAt,
});
const split = (needs: NeedItem[], states: ItemState[]) => {
  const { shown, hidden } = splitHandled(needs, states, NOW);
  return { shown: shown.map((item) => item.id), hidden: hidden.map((item) => item.need.id) };
};

describe('splitHandled', () => {
  it('shows everything the user has not put away', () => {
    expect(split([need('a', daysAgo(2))], [state('other', daysAgo(1))])).toEqual({
      shown: ['a'],
      hidden: [],
    });
  });

  it('hides a dismissed item until something new happens to it', () => {
    expect(split([need('a', daysAgo(2))], [state('a', daysAgo(1))])).toEqual({
      shown: [],
      hidden: ['a'],
    });
    expect(split([need('a', daysAgo(0.5))], [state('a', daysAgo(1))])).toEqual({
      shown: ['a'],
      hidden: [],
    });
  });

  it('hides a snoozed item until its snooze ends', () => {
    const tomorrow = new Date(NOW.getTime() + 86_400_000).toISOString();
    expect(split([need('a', daysAgo(2))], [state('a', daysAgo(1), tomorrow)])).toEqual({
      shown: [],
      hidden: ['a'],
    });
    expect(split([need('a', daysAgo(2))], [state('a', daysAgo(1), daysAgo(0.1))])).toEqual({
      shown: ['a'],
      hidden: [],
    });
    expect(split([need('a', daysAgo(0.5))], [state('a', daysAgo(1), tomorrow)])).toEqual({
      shown: ['a'],
      hidden: [],
    });
  });

  it('says how each hidden item was put away', () => {
    const tomorrow = new Date(NOW.getTime() + 86_400_000).toISOString();
    const { hidden } = splitHandled(
      [need('a', daysAgo(2)), need('b', daysAgo(2))],
      [state('a', daysAgo(1)), state('b', daysAgo(1), tomorrow)],
      NOW,
    );
    expect(hidden.map(({ state: how, until }) => [how, until])).toEqual([
      ['dismissed', null],
      ['snoozed', tomorrow],
    ]);
  });
});
