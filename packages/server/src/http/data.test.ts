import type { NeedItem, NeedsList, Overview } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { NOW } from '../data/data.test-support.js';
import { setItemState } from '../db/item-state.js';
import { appWithData, UNPUSHED } from './data.test-support.js';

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

  it('answers 404 for an item that does not exist', async () => {
    const response = await appWithData().get('/api/v1/needs/conflict:nothing/at/all');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });
});
