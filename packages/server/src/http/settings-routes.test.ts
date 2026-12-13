import type { Settings } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../config/schema.js';
import { listSettings } from '../config/settings.js';
import { openDatabase } from '../db/open.js';
import { createApp } from './app.js';
import { appWithData, LOCAL } from './data.test-support.js';
import { quietLive } from './live.test-support.js';

describe('GET /api/v1/settings', () => {
  const answer: Settings = {
    settings: listSettings(defaultConfig(), { port: 'environment' }),
    file: { path: '/home/rowan/.config/repo-pulse/config.toml', found: false },
    token: 'gh',
    telegram: { state: 'off', lastSentAt: null },
    conductor: {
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
    store: 'linux',
    dataDir: '/home/rowan/.local/share/repo-pulse',
    version: '1.2.3',
  };
  const app = (source: () => Settings) =>
    createApp({
      db: openDatabase(':memory:'),
      port: 4242,
      version: '1.2.3',
      live: quietLive(),
      settings: source,
    });

  it('answers with what is in effect and where it came from', async () => {
    const response = await app(() => answer).request('/api/v1/settings', { headers: LOCAL });
    expect(response.status).toBe(200);
    const settings = (await response.json()) as Settings;
    expect(settings).toEqual(answer);
    expect(settings.settings.find((setting) => setting.key === 'port')).toEqual({
      key: 'port',
      value: 4242,
      source: 'environment',
    });
  });

  it('asks again on every request, because the token is only found once it is looked for', async () => {
    let token: Settings['token'] = 'none';
    const served = app(() => ({ ...answer, token }));
    const read = async () =>
      ((await (await served.request('/api/v1/settings', { headers: LOCAL })).json()) as Settings)
        .token;
    expect(await read()).toBe('none');
    token = 'gh';
    expect(await read()).toBe('gh');
  });

  it('is refused to a page of another site, like every route', async () => {
    const response = await app(() => answer).request('/api/v1/settings', {
      headers: { host: 'evil.example' },
    });
    expect(response.status).toBe(403);
  });

  it('does not exist where the server was given no settings', async () => {
    expect((await appWithData().get('/api/v1/settings')).status).toBe(404);
  });
});
