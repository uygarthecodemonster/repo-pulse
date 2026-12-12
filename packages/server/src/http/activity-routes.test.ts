import type { FeedList } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { daysAgo, run, VIEWER } from '../data/data.test-support.js';
import { MAX_FEED } from '../data/activity.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveEvents } from '../github/events.js';
import { appWithData } from './data.test-support.js';

const HARBOR = 'tidewater/harbor-web';
const event = (
  id: string,
  kind: 'push' | 'comment' | 'release',
  repo: string,
  actor: string,
  days: number,
) => ({
  id,
  kind,
  repo,
  actor,
  at: daysAgo(days),
  title: id,
  number: null,
  detail: null,
  url: `https://github.com/${repo}`,
});

function withFeed() {
  const data = appWithData();
  saveEvents(data.db, [
    event('a', 'push', HARBOR, 'imani-o', 1),
    event('b', 'comment', HARBOR, VIEWER, 2),
    event('c', 'release', 'rowan-vale/atlas-cli', VIEWER, 3),
  ]);
  saveRuns(data.db, [run({ id: 5, updated_at: daysAgo(0.5) })]);
  return data;
}
const entries = async (get: (path: string) => Promise<Response>, query = '') => {
  const response = await get(`/api/v1/activity${query}`);
  expect(response.status).toBe(200);
  return ((await response.json()) as FeedList).entries.map((entry) => entry.id);
};

describe('GET /api/v1/activity', () => {
  it('answers with the feed, newest first', async () => {
    expect(await entries(withFeed().get)).toEqual(['ci:5', 'a', 'b', 'c']);
  });

  it('filters by repository, kind and involvement', async () => {
    const { get } = withFeed();
    expect(await entries(get, '?repo=Tidewater/Harbor-Web')).toEqual(['a', 'b']);
    expect(await entries(get, '?kind=push,release')).toEqual(['a', 'c']);
    expect(await entries(get, '?kind=ci&me=1')).toEqual(['ci:5']);
    expect(await entries(get, '?me=1')).toEqual(['ci:5', 'b', 'c']);
    expect(await entries(get, '?repo=&kind=&me=0')).toHaveLength(4);
  });

  it('ignores a kind it does not know and a limit that is not a count', async () => {
    const { get } = withFeed();
    expect(await entries(get, '?kind=push,telepathy')).toEqual(['a']);
    expect(await entries(get, '?limit=2')).toEqual(['ci:5', 'a']);
    expect(await entries(get, '?limit=0')).toHaveLength(4);
    expect(await entries(get, '?limit=many')).toHaveLength(4);
    expect(await entries(get, `?limit=${String(MAX_FEED * 10)}`)).toHaveLength(4);
  });
});
