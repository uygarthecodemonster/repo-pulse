import type { LiveEvent, NeedItem, NeedsList, Overview } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { needRef } from '../conductor/send-a-team.js';
import { daysAgo, NOW, repo } from '../data/data.test-support.js';
import { listItemStates, setItemState } from '../db/item-state.js';
import { saveCommits } from '../github/commit-store.js';
import { listRepos, replaceRepos } from '../github/repo-store.js';
import { createApp } from './app.js';
import { appWithData, UNPUSHED } from './data.test-support.js';
import { quietLive } from './live.test-support.js';

const ids = (needs: readonly NeedItem[]) => needs.map((need) => need.id);

describe('GET /api/v1/overview', () => {
  it('answers with the whole page', async () => {
    const response = await appWithData().get('/api/v1/overview');
    expect(response.status).toBe(200);
    const overview = (await response.json()) as Overview;
    expect(ids(overview.needs)).toEqual(['conflict:PR_1', UNPUSHED]);
    expect(overview.fleet.map((tile) => tile.name)).toEqual(['harbor-web', 'atlas-cli']);
    expect(overview.week[0]?.day).toBe('2026-03-09');
    expect(overview.hidden).toBe(0);
  });

  it('narrows the lanes to one repository', async () => {
    const response = await appWithData().get('/api/v1/overview?repo=rowan-vale/atlas-cli');
    const overview = (await response.json()) as Overview;
    expect(ids(overview.needs)).toEqual([UNPUSHED]);
    expect(overview.fleet).toHaveLength(2);
    const all = (await (await appWithData().get('/api/v1/overview?repo=')).json()) as Overview;
    expect(all.needs).toHaveLength(2);
  });
});

describe('GET /api/v1/needs', () => {
  it('lists what needs the user, and apart from it what they put away', async () => {
    const { db, get } = appWithData();
    setItemState(db, 'conflict:PR_1', null, NOW);
    const list = (await (await get('/api/v1/needs')).json()) as NeedsList;
    expect(ids(list.needs)).toEqual([UNPUSHED]);
    expect(list.hidden).toMatchObject([
      { need: { id: 'conflict:PR_1' }, state: 'dismissed', until: null },
    ]);
  });

  it('narrows both lists to one repository', async () => {
    const { db, get } = appWithData();
    setItemState(db, 'conflict:PR_1', null, NOW);
    const here = (await (await get('/api/v1/needs?repo=rowan-vale/atlas-cli')).json()) as NeedsList;
    expect([ids(here.needs), here.hidden]).toEqual([[UNPUSHED], []]);
    const there = (await (
      await get('/api/v1/needs?repo=tidewater/harbor-web')
    ).json()) as NeedsList;
    expect([there.needs, there.hidden.length]).toEqual([[], 1]);
  });
});

describe('GET /api/v1/needs/:id', () => {
  it('finds one item by an id that holds a path, encoded or not', async () => {
    const { get } = appWithData();
    const encoded = await get(`/api/v1/needs/${encodeURIComponent(UNPUSHED)}`);
    expect(encoded.status).toBe(200);
    expect(await encoded.json()).toMatchObject({ id: UNPUSHED, kind: 'unpushed' });
    const plain = await get('/api/v1/needs/conflict:PR_1');
    expect(await plain.json()).toMatchObject({ id: 'conflict:PR_1', repo: 'tidewater/harbor-web' });
  });

  it('still finds an item the user put away', async () => {
    const { db, get } = appWithData();
    setItemState(db, 'conflict:PR_1', null, NOW);
    expect((await get('/api/v1/needs/conflict:PR_1')).status).toBe(200);
  });

  it('finds the need a Send a team link names by its ref, and answers with its full id', async () => {
    const { db, get } = appWithData();
    replaceRepos(db, [...listRepos(db), repo('rowan-vale/tinycron')]);
    saveCommits(db, [
      { repo: 'rowan-vale/tinycron', oid: 'c1', at: daysAgo(30), additions: 1, deletions: 0 },
    ]);
    const id = 'project-quiet:rowan-vale/tinycron';
    const found = await get(`/api/v1/needs/${needRef(id)}`);
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({
      id,
      kind: 'project-quiet',
      repo: 'rowan-vale/tinycron',
    });
    expect((await get(`/api/v1/needs/${needRef('conflict:PR_1')}`)).status).toBe(200);
    // A ref of no need, or one that only looks like a ref, is nothing.
    expect((await get(`/api/v1/needs/${needRef('project-quiet:nothing')}`)).status).toBe(404);
    expect((await get(`/api/v1/needs/${needRef(id).toUpperCase()}`)).status).toBe(404);
  });

  it('answers 404 for an item that does not exist', async () => {
    const response = await appWithData().get('/api/v1/needs/conflict:nothing/at/all');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });
});

describe('putting an item away', () => {
  const TOMORROW = '2026-03-10T08:00:00.000Z';
  const listen = (live: ReturnType<typeof appWithData>['live']) => {
    const events: LiveEvent[] = [];
    live.bus.subscribe((event) => events.push(event));
    return events;
  };

  it('snoozes an item until a time and tells open pages', async () => {
    const { db, live, get, post } = appWithData();
    const events = listen(live);
    const response = await post('/api/v1/needs/snooze', { id: UNPUSHED, until: TOMORROW });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(listItemStates(db)).toEqual([
      { itemId: UNPUSHED, state: 'snoozed', until: TOMORROW, createdAt: NOW.toISOString() },
    ]);
    expect(events).toEqual([{ type: 'changed', topics: ['needs'] }]);
    const list = (await (await get('/api/v1/needs')).json()) as NeedsList;
    expect(ids(list.needs)).toEqual(['conflict:PR_1']);
    expect(list.hidden).toMatchObject([{ state: 'snoozed', until: TOMORROW }]);
  });

  it('accepts a time with an offset and stores it in UTC', async () => {
    const { db, post } = appWithData();
    const response = await post('/api/v1/needs/snooze', {
      id: UNPUSHED,
      until: '2026-03-10T09:00:00+01:00',
    });
    expect(response.status).toBe(204);
    expect(listItemStates(db)[0]?.until).toBe(TOMORROW);
  });

  it('dismisses an item, and restores it', async () => {
    const { db, live, get, post } = appWithData();
    expect((await post('/api/v1/needs/dismiss', { id: 'conflict:PR_1' })).status).toBe(204);
    expect(listItemStates(db)).toMatchObject([
      { itemId: 'conflict:PR_1', state: 'dismissed', until: null },
    ]);
    expect(((await (await get('/api/v1/overview')).json()) as Overview).hidden).toBe(1);

    const events = listen(live);
    expect((await post('/api/v1/needs/restore', { id: 'conflict:PR_1' })).status).toBe(204);
    expect(listItemStates(db)).toEqual([]);
    expect(events).toEqual([{ type: 'changed', topics: ['needs'] }]);
  });

  it('answers 404 for an item that does not exist or was not put away', async () => {
    const { db, live, post } = appWithData();
    const events = listen(live);
    expect(
      (await post('/api/v1/needs/snooze', { id: 'conflict:nothing', until: TOMORROW })).status,
    ).toBe(404);
    expect((await post('/api/v1/needs/dismiss', { id: 'conflict:nothing' })).status).toBe(404);
    expect((await post('/api/v1/needs/restore', { id: UNPUSHED })).status).toBe(404);
    expect(listItemStates(db)).toEqual([]);
    expect(events).toEqual([]);
  });

  it('refuses a body it does not understand', async () => {
    const { db, post } = appWithData();
    const bad = [
      ['/api/v1/needs/snooze', { id: UNPUSHED }],
      ['/api/v1/needs/snooze', { id: UNPUSHED, until: 'tomorrow' }],
      ['/api/v1/needs/snooze', { id: UNPUSHED, until: '2026-03-09T09:00:00.000Z' }],
      ['/api/v1/needs/snooze', { id: UNPUSHED, until: NOW.toISOString() }],
      ['/api/v1/needs/dismiss', { id: '' }],
      ['/api/v1/needs/dismiss', { id: 7 }],
      ['/api/v1/needs/dismiss', 'not json'],
      ['/api/v1/needs/restore', {}],
      ['/api/v1/needs/restore', '['],
    ] as const;
    for (const [path, body] of bad) {
      const response = await post(path, body);
      expect([path, response.status]).toEqual([path, 400]);
      expect(await response.json()).toEqual({ error: 'bad_request' });
    }
    expect(listItemStates(db)).toEqual([]);
  });

  it('refuses a request from another site', async () => {
    const { db } = appWithData();
    const app = createApp({ db, port: 4242, version: '1', live: quietLive(), now: () => NOW });
    const response = await app.request('/api/v1/needs/dismiss', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:4242',
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ id: UNPUSHED }),
    });
    expect(response.status).toBe(403);
    expect(listItemStates(db)).toEqual([]);
  });
});
