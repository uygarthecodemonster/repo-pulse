import type { FeedEntry } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { feedEntry } from './activity.test-support';
import {
  groupByDay,
  kindsOf,
  readFeedView,
  sentenceOf,
  splitNew,
  toggleType,
  writeFeedView,
} from './logic';

const view = (query = '') => readFeedView(new URLSearchParams(query));

describe('the feed’s view', () => {
  it('is everything, from a plain address', () => {
    expect(view()).toEqual({ repo: null, types: [], me: false });
    expect(writeFeedView(view()).toString()).toBe('');
    expect(kindsOf(view())).toEqual([]);
  });

  it('keeps the repository, the types and "involves me" in the address', () => {
    const read = view('repo=tidewater%2Fharbor-web&type=reviews,prs,nonsense&me=1');
    expect(read).toEqual({ repo: 'tidewater/harbor-web', types: ['prs', 'reviews'], me: true });
    expect(writeFeedView(read).toString()).toBe(
      'repo=tidewater%2Fharbor-web&type=prs%2Creviews&me=1',
    );
    expect(kindsOf(read)).toEqual(['pr-opened', 'pr-merged', 'pr-closed', 'review']);
  });

  it('turns a type on and off, keeping the types in their fixed order', () => {
    const on = toggleType(toggleType(view(), 'ci'), 'pushes');
    expect(on.types).toEqual(['pushes', 'ci']);
    expect(toggleType(on, 'pushes').types).toEqual(['ci']);
  });
});

describe('sentenceOf', () => {
  const said = (entry: FeedEntry) => {
    const { actor, verb, number, object } = sentenceOf(entry);
    return [actor, verb, number, object].filter((part) => part !== null).join(' ');
  };

  it('says who did what to what', () => {
    expect(
      said(feedEntry('pr-merged', { number: 905, title: 'Paginate the audit log endpoint' })),
    ).toBe('rowan-vale merged #905 Paginate the audit log endpoint');
    expect(
      said(feedEntry('issue-closed', { number: 29, title: 'Crash on an empty config file' })),
    ).toBe('rowan-vale closed issue #29 Crash on an empty config file');
    expect(
      said(
        feedEntry('review-comment', {
          actor: 'imani-o',
          number: 488,
          title: 'Lazy-load the table',
        }),
      ),
    ).toBe('imani-o commented on the code of #488 Lazy-load the table');
    expect(said(feedEntry('release', { title: 'v1.8.0' }))).toBe('rowan-vale released v1.8.0');
  });

  it('marks a branch as code, and carries a few more words when there are any', () => {
    expect(
      sentenceOf(feedEntry('push', { title: 'feat/sync-engine', detail: '3 commits' })),
    ).toMatchObject({
      verb: 'pushed to',
      object: 'feat/sync-engine',
      code: true,
      detail: '3 commits',
      passed: null,
    });
    expect(sentenceOf(feedEntry('review', { number: 77, detail: 'Approved' }))).toMatchObject({
      code: false,
      detail: 'Approved',
    });
  });

  it('says whether a CI run passed', () => {
    expect(sentenceOf(feedEntry('ci', { title: 'CI on main', detail: 'Failed' })).passed).toBe(
      false,
    );
    expect(sentenceOf(feedEntry('ci', { title: 'CI on main', detail: 'Passed' })).passed).toBe(
      true,
    );
  });
});

describe('groupByDay', () => {
  const NOW = new Date(2026, 2, 12, 15, 0);
  const at = (day: number, hour: number, year = 2026) => new Date(year, 2, day, hour).toISOString();

  it('names today and yesterday, and gives earlier days their date', () => {
    const days = groupByDay(
      [
        feedEntry('push', { id: 'a', at: at(12, 14) }),
        feedEntry('push', { id: 'b', at: at(12, 9) }),
        feedEntry('push', { id: 'c', at: at(11, 23) }),
        feedEntry('push', { id: 'd', at: at(9, 8) }),
        feedEntry('push', { id: 'e', at: at(9, 8, 2025) }),
      ],
      NOW,
    );
    expect(
      days.map((day) => [
        day.label.replace(/[^A-Za-z0-9 ]/g, ''),
        day.entries.map((entry) => entry.id),
      ]),
    ).toEqual([
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      [expect.stringMatching(/Monday.*9|9.*Monday/), ['d']],
      [expect.stringMatching(/2025/), ['e']],
    ]);
    expect(days[2]?.label).not.toMatch(/2026/);
  });

  it('is empty for an empty feed', () => {
    expect(groupByDay([], NOW)).toEqual([]);
  });
});

describe('splitNew', () => {
  const entries = ['c', 'b', 'a'].map((id) => feedEntry('push', { id }));

  it('shows everything to a reader who has seen nothing, or who changed the view', () => {
    expect(splitNew(entries, null, 'all')).toEqual({ shown: entries, held: 0 });
    expect(splitNew(entries, { key: 'other', ids: new Set(['a']) }, 'all')).toEqual({
      shown: entries,
      held: 0,
    });
  });

  it('holds back what arrived since, and counts it', () => {
    const { shown, held } = splitNew(entries, { key: 'all', ids: new Set(['a', 'b']) }, 'all');
    expect(shown.map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(held).toBe(1);
  });
});
