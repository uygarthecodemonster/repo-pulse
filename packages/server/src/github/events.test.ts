import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import {
  eventsPath,
  listEvents,
  mapEvent,
  removeEventsBefore,
  saveEvents,
  type EventNode,
} from './events.js';

const REPO = 'Tidewater/Harbor-Web';
const event = (type: string, payload: unknown, changes: Partial<EventNode> = {}): EventNode => ({
  id: '5001',
  type,
  actor: { login: 'imani-o' },
  created_at: '2026-03-09T09:30:00Z',
  payload,
  ...changes,
});
const base = {
  id: '5001',
  repo: 'tidewater/harbor-web',
  actor: 'imani-o',
  at: '2026-03-09T09:30:00.000Z',
};
const web = 'https://github.com/tidewater/harbor-web';

describe('eventsPath', () => {
  it('asks for the newest events of one repository', () => {
    expect(eventsPath('a/b')).toBe('/repos/a/b/events?per_page=50');
  });
});

describe('mapEvent', () => {
  it('maps a push to a branch, linking to what changed', () => {
    const push = event('PushEvent', { ref: 'refs/heads/feat/cart', before: 'aaa', head: 'bbb' });
    expect(mapEvent(push, REPO)).toEqual({
      ...base,
      kind: 'push',
      title: 'feat/cart',
      number: null,
      detail: null,
      url: `${web}/compare/aaa...bbb`,
    });
  });

  it('maps a push without hashes, and skips a pushed tag', () => {
    expect(mapEvent(event('PushEvent', { ref: 'refs/heads/feat/cart' }), REPO)?.url).toBe(
      `${web}/commits/feat%2Fcart`,
    );
    expect(mapEvent(event('PushEvent', { ref: 'refs/tags/v1.0.0' }), REPO)).toBeNull();
    expect(mapEvent(event('PushEvent', {}), REPO)).toBeNull();
  });

  it('maps a pull request being opened, merged and closed', () => {
    const pr = { number: 482, title: 'Migrate checkout form', html_url: `${web}/pull/482` };
    const kind = (action: string, extra = {}) =>
      mapEvent(event('PullRequestEvent', { action, pull_request: { ...pr, ...extra } }), REPO)
        ?.kind;
    expect(
      mapEvent(event('PullRequestEvent', { action: 'opened', pull_request: pr }), REPO),
    ).toEqual({
      ...base,
      kind: 'pr-opened',
      title: 'Migrate checkout form',
      number: 482,
      detail: null,
      url: `${web}/pull/482`,
    });
    expect(kind('reopened')).toBe('pr-opened');
    expect(kind('closed', { merged: true })).toBe('pr-merged');
    expect(kind('merged')).toBe('pr-merged');
    expect(kind('closed')).toBe('pr-closed');
    expect(kind('labeled')).toBeUndefined();
  });

  it('still maps a pull request when GitHub sends only its number', () => {
    const trimmed = event('PullRequestEvent', {
      action: 'opened',
      number: 482,
      pull_request: { id: 1 },
    });
    expect(mapEvent(trimmed, REPO)).toMatchObject({
      title: '',
      number: 482,
      url: `${web}/pull/482`,
    });
    const bare = event('PullRequestEvent', { action: 'opened' });
    expect(mapEvent(bare, REPO)).toMatchObject({ title: '', number: null, url: web });
  });

  it('maps an issue being opened and closed', () => {
    const issue = { number: 57, title: 'Support config profiles' };
    const map = (action: string) => mapEvent(event('IssuesEvent', { action, issue }), REPO);
    expect(map('opened')).toMatchObject({
      kind: 'issue-opened',
      number: 57,
      url: `${web}/issues/57`,
    });
    expect(map('reopened')?.kind).toBe('issue-opened');
    expect(map('closed')?.kind).toBe('issue-closed');
    expect(map('assigned')).toBeNull();
  });

  it('maps a comment to one short line', () => {
    const body = `Looks good.\r\n\r\n${'One more thing though. '.repeat(20)}`;
    const comment = event('IssueCommentEvent', {
      action: 'created',
      issue: { number: 57, title: 'Support config profiles' },
      comment: { html_url: `${web}/issues/57#issuecomment-9`, body },
    });
    const mapped = mapEvent(comment, REPO);
    expect(mapped).toMatchObject({
      kind: 'comment',
      number: 57,
      url: `${web}/issues/57#issuecomment-9`,
    });
    expect(mapped?.detail).toHaveLength(140);
    expect(mapped?.detail?.startsWith('Looks good. One more thing though.')).toBe(true);

    const empty = event('IssueCommentEvent', {
      action: 'created',
      issue: { number: 57 },
      comment: { body: '  ' },
    });
    expect(mapEvent(empty, REPO)).toMatchObject({ detail: null, url: `${web}/issues/57` });
    expect(mapEvent(event('IssueCommentEvent', { action: 'deleted' }), REPO)).toBeNull();
  });

  it('maps a review with its verdict, and a review comment', () => {
    const pull_request = { number: 482, title: 'Migrate checkout form' };
    const review = event('PullRequestReviewEvent', {
      action: 'created',
      pull_request,
      review: { state: 'CHANGES_REQUESTED', html_url: `${web}/pull/482#pullrequestreview-3` },
    });
    expect(mapEvent(review, REPO)).toMatchObject({
      kind: 'review',
      detail: 'Changes requested',
      url: `${web}/pull/482#pullrequestreview-3`,
    });
    expect(
      mapEvent(event('PullRequestReviewEvent', { pull_request, review: {} }), REPO),
    ).toMatchObject({
      detail: null,
      url: `${web}/pull/482`,
    });

    const comment = event('PullRequestReviewCommentEvent', {
      action: 'created',
      pull_request,
      comment: { body: 'Could this be a constant?' },
    });
    expect(mapEvent(comment, REPO)).toMatchObject({
      kind: 'review-comment',
      detail: 'Could this be a constant?',
    });
    expect(mapEvent(event('PullRequestReviewCommentEvent', { action: 'edited' }), REPO)).toBeNull();
  });

  it('maps a published release', () => {
    const release = {
      tag_name: 'v2.1.0',
      name: 'Harbor 2.1',
      html_url: `${web}/releases/tag/v2.1.0`,
    };
    expect(mapEvent(event('ReleaseEvent', { action: 'published', release }), REPO)).toMatchObject({
      kind: 'release',
      title: 'Harbor 2.1',
      url: `${web}/releases/tag/v2.1.0`,
    });
    expect(
      mapEvent(
        event('ReleaseEvent', { action: 'published', release: { tag_name: 'v2.1.0' } }),
        REPO,
      )?.title,
    ).toBe('v2.1.0');
    expect(mapEvent(event('ReleaseEvent', { action: 'published' }), REPO)).toMatchObject({
      title: 'Release',
      url: `${web}/releases`,
    });
    expect(mapEvent(event('ReleaseEvent', { action: 'edited', release }), REPO)).toBeNull();
  });

  it('skips events the feed does not show, and events it cannot read', () => {
    expect(mapEvent(event('WatchEvent', { action: 'started' }), REPO)).toBeNull();
    expect(mapEvent({ id: '1' }, REPO)).toBeNull();
    expect(mapEvent(event('PushEvent', null), REPO)).toBeNull();
    expect(mapEvent(event('PushEvent', 'text'), REPO)).toBeNull();
  });

  it('names a missing actor "ghost"', () => {
    const push = event('PushEvent', { ref: 'refs/heads/main' }, { actor: null });
    expect(mapEvent(push, REPO)?.actor).toBe('ghost');
  });
});

describe('the store of events', () => {
  const push = (id: string, at: string, repo = 'a/one') =>
    mapEvent(event('PushEvent', { ref: 'refs/heads/main' }, { id, created_at: at }), repo);

  it('stores each event once and lists them newest first', () => {
    const db = openDatabase(':memory:');
    const events = [
      push('1', '2026-03-01T00:00:00Z'),
      push('2', '2026-03-03T00:00:00Z'),
      push('3', '2026-03-02T00:00:00Z', 'a/two'),
    ].filter((entry) => entry !== null);
    expect(saveEvents(db, events)).toBe(3);
    expect(saveEvents(db, events)).toBe(0);
    expect(listEvents(db).map((entry) => entry.id)).toEqual(['2', '3', '1']);
    expect(listEvents(db, 2).map((entry) => entry.id)).toEqual(['2', '3']);
    expect(listEvents(db, 10, 'a/two').map((entry) => entry.id)).toEqual(['3']);

    removeEventsBefore(db, new Date('2026-03-02T00:00:00Z'));
    expect(listEvents(db).map((entry) => entry.id)).toEqual(['2', '3']);
  });
});
