import type { LiveEvent, NeedsList, Overview, RepoDetail, RepoList } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { listPauses } from '../db/project-pauses.js';
import { appWithData, UNPUSHED } from './data.test-support.js';
import type { quietLive } from './live.test-support.js';

/** What open pages are told from now on. */
function listen(live: ReturnType<typeof quietLive>): LiveEvent[] {
  const events: LiveEvent[] = [];
  live.bus.subscribe((event) => events.push(event));
  return events;
}

const ASIDE = {
  repo: 'rowan-vale/atlas-cli',
  reason: 'Waiting for the API freeze',
  until: '2026-03-19',
  endsOnActivity: false,
};

describe('POST /api/v1/projects/set-aside', () => {
  it('sets a project aside, hides what it needs and tells open pages', async () => {
    const { db, live, get, post } = appWithData();
    const events = listen(live);
    const response = await post('/api/v1/projects/set-aside', ASIDE);
    expect(response.status).toBe(204);
    expect(listPauses(db)).toEqual([{ ...ASIDE, since: '2026-03-09T10:00:00.000Z' }]);
    expect(events).toEqual([{ type: 'changed', topics: ['needs'] }]);

    const list = (await (await get('/api/v1/needs')).json()) as NeedsList;
    expect(list.needs.map((need) => need.id)).toEqual(['conflict:PR_1']);
    expect(list.hidden).toEqual([]);
    expect(list.aside).toEqual([{ ...ASIDE, name: 'atlas-cli' }]);
    const here = (await (await get(`/api/v1/needs?repo=${ASIDE.repo}`)).json()) as NeedsList;
    expect(here).toEqual({ needs: [], hidden: [], aside: list.aside });
    const there = (await (
      await get('/api/v1/needs?repo=tidewater/harbor-web')
    ).json()) as NeedsList;
    expect(there.aside).toEqual([]);

    const overview = (await (await get('/api/v1/overview')).json()) as Overview;
    expect(overview.hidden).toBe(0);
    expect(overview.fleet.find((tile) => tile.repo === ASIDE.repo)).toMatchObject({
      state: 'aside',
      needs: 0,
      aside: { reason: ASIDE.reason, until: ASIDE.until },
    });
    const elsewhere = (await (
      await get('/api/v1/overview?repo=tidewater/harbor-web')
    ).json()) as Overview;
    expect(elsewhere.aside).toEqual([]);

    const { repos } = (await (await get('/api/v1/repos')).json()) as RepoList;
    expect(repos.find((row) => row.id === ASIDE.repo)).toMatchObject({
      needs: 0,
      aside: { until: ASIDE.until },
    });
    const detail = (await (await get(`/api/v1/repos/${ASIDE.repo}`)).json()) as RepoDetail;
    expect(detail.needs).toEqual([]);
    expect(detail.aside).toEqual({ reason: ASIDE.reason, until: ASIDE.until });
  });

  it('keeps the reason on one line, without anything that does not show', async () => {
    const { db, post } = appWithData();
    const reason = '  Waiting\nfor the‮ API​ freeze  ';
    expect((await post('/api/v1/projects/set-aside', { ...ASIDE, reason })).status).toBe(204);
    expect(listPauses(db)[0]?.reason).toBe('Waiting for the API freeze');
  });

  it('takes the project however its id is spelled, and keeps it as the cache names it', async () => {
    const { db, post } = appWithData();
    const response = await post('/api/v1/projects/set-aside', {
      ...ASIDE,
      repo: 'Rowan-Vale/Atlas-CLI',
    });
    expect(response.status).toBe(204);
    expect(listPauses(db)[0]?.repo).toBe('rowan-vale/atlas-cli');
  });

  it('takes a last day from today to a year and a day ahead', async () => {
    const { post } = appWithData();
    for (const until of ['2026-03-09', '2027-03-10']) {
      expect((await post('/api/v1/projects/set-aside', { ...ASIDE, until })).status).toBe(204);
    }
  });

  it('refuses a body it does not understand, and changes nothing', async () => {
    const { db, live, post } = appWithData();
    const events = listen(live);
    const bad = [
      { ...ASIDE, until: '2026-03-08' },
      { ...ASIDE, until: '2027-03-11' },
      { ...ASIDE, until: '2026-02-30' },
      { ...ASIDE, until: '2026-13-01' },
      { ...ASIDE, until: '2026-00-10' },
      { ...ASIDE, until: '2026-04-32' },
      { ...ASIDE, until: '19 March' },
      { ...ASIDE, reason: '' },
      { ...ASIDE, reason: ' ​\n ' },
      { ...ASIDE, reason: 'x'.repeat(201) },
      { ...ASIDE, reason: 7 },
      { ...ASIDE, repo: '' },
      { ...ASIDE, endsOnActivity: 'yes' },
      { repo: ASIDE.repo },
      'not json',
    ];
    for (const body of bad) {
      expect((await post('/api/v1/projects/set-aside', body)).status).toBe(400);
    }
    expect(listPauses(db)).toEqual([]);
    expect(events).toEqual([]);
  });

  it('takes a reason as long as allowed', async () => {
    const { db, post } = appWithData();
    const reason = 'é'.repeat(200);
    expect((await post('/api/v1/projects/set-aside', { ...ASIDE, reason })).status).toBe(204);
    expect(listPauses(db)[0]?.reason).toBe(reason);
  });

  it('answers 404 for a project repo-pulse does not know', async () => {
    const { db, post } = appWithData();
    const response = await post('/api/v1/projects/set-aside', {
      ...ASIDE,
      repo: 'rowan-vale/nope',
    });
    expect(response.status).toBe(404);
    expect(listPauses(db)).toEqual([]);
  });
});

describe('POST /api/v1/projects/resume', () => {
  it('takes a project up again, and brings back what it needs', async () => {
    const { db, live, get, post } = appWithData();
    await post('/api/v1/projects/set-aside', ASIDE);
    const events = listen(live);
    const response = await post('/api/v1/projects/resume', { repo: 'Rowan-Vale/Atlas-Cli' });
    expect(response.status).toBe(204);
    expect(listPauses(db)).toEqual([]);
    expect(events).toEqual([{ type: 'changed', topics: ['needs'] }]);
    const list = (await (await get('/api/v1/needs')).json()) as NeedsList;
    expect(list.needs.map((need) => need.id)).toContain(UNPUSHED);
    expect(list.aside).toEqual([]);
  });

  it('answers 404 for a project that is not set aside, and 400 for a body it does not understand', async () => {
    const { post } = appWithData();
    expect((await post('/api/v1/projects/resume', { repo: ASIDE.repo })).status).toBe(404);
    expect((await post('/api/v1/projects/resume', { repo: '' })).status).toBe(400);
    expect((await post('/api/v1/projects/resume', '[')).status).toBe(400);
  });
});
