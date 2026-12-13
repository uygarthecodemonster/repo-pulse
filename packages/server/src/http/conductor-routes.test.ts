import type { AttentionItem, ConductorOverview } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { writeStoredMeta, writeStoredStatus } from '../conductor/status.js';
import { replaceAttention } from '../conductor/store.js';
import { configView, offView, writeConfigView } from '../config/view.js';
import { defaultConfig } from '../config/schema.js';
import { NOW } from '../data/data.test-support.js';
import { appWithData } from './data.test-support.js';

const ORIGIN = 'http://127.0.0.1:3000';
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

const item = (id: string, expiresAt: string | null): AttentionItem => ({
  id,
  kind: 'approval',
  mission: 'm-1',
  project: 'tidewater/harbor-web',
  repo: 'tidewater/harbor-web',
  agent: null,
  askedBy: null,
  riskClass: null,
  since: at(-10),
  expiresAt,
  title: 'Approval: a shell command',
  link: `${ORIGIN}/attention/${id}`,
});

const META = {
  budgets: [{ name: 'spendUsd' as const, used: 4.2, limit: 25, estimated: true }],
  usage: [{ name: 'Claude plan', usedShare: 0.62, resetsAt: at(120) }],
  waiting: 3,
};

/** An application whose cache holds what a round of reading Conductor left. */
function withConductor(url: string) {
  const data = appWithData();
  const config = defaultConfig();
  config.conductor.url = url;
  writeConfigView(data.db, url === '' ? offView() : configView(config), NOW);
  writeStoredStatus(
    data.db,
    {
      url: ORIGIN,
      state: 'connected',
      readAt: at(-1),
      theirContract: null,
      tokenFrom: 'store',
      onHold: false,
      killed: true,
    },
    NOW,
  );
  writeStoredMeta(data.db, META, NOW);
  replaceAttention(
    data.db,
    [item('ap-1', null), item('ap-2', at(5)), item('ap-3', at(-1))],
    at(-1),
  );
  return data;
}

describe('GET /api/v1/conductor', () => {
  it('says how Conductor was last read, its budgets and its usage, and what still waits', async () => {
    const response = await withConductor(ORIGIN).get('/api/v1/conductor');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: {
        state: 'connected',
        url: ORIGIN,
        readAt: at(-1),
        theirContract: null,
        tokenFrom: 'store',
        onHold: false,
        killed: true,
        foreignMarks: 0,
        foreignManifests: 0,
        manifestContract: null,
      },
      budgets: META.budgets,
      usage: META.usage,
      // The approval past its time was denied already.
      waiting: 2,
    } satisfies ConductorOverview);
  });

  it('says it is off, and nothing else, when no address is set', async () => {
    const response = await withConductor('').get('/api/v1/conductor');
    expect(await response.json()).toEqual({
      status: {
        state: 'off',
        url: null,
        readAt: null,
        theirContract: null,
        tokenFrom: 'none',
        onHold: false,
        killed: false,
        foreignMarks: 0,
        foreignManifests: 0,
        manifestContract: null,
      },
      budgets: [],
      usage: [],
      waiting: 0,
    } satisfies ConductorOverview);
  });

  it('says nothing of what a Conductor at another address left, until this one is read', async () => {
    const response = await withConductor('http://127.0.0.1:3100').get('/api/v1/conductor');
    expect(await response.json()).toMatchObject({
      status: { state: 'connecting', url: 'http://127.0.0.1:3100', readAt: null },
      budgets: [],
      usage: [],
      waiting: 0,
    });
  });

  it('says it is off when the server left no view of the configuration', async () => {
    const { get } = appWithData();
    const overview = (await (await get('/api/v1/conductor')).json()) as ConductorOverview;
    expect(overview.status.state).toBe('off');
  });
});
