import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { checkOrigin, localOnly, type RequestOrigin } from './local-only.js';

const options = { port: 4242 };
const own: RequestOrigin = { host: '127.0.0.1:4242', origin: undefined, fetchSite: undefined };

describe('checkOrigin', () => {
  it('accepts a local program, which sends only a Host', () => {
    expect(checkOrigin(own, options)).toBeNull();
    expect(checkOrigin({ ...own, host: 'localhost:4242' }, options)).toBeNull();
    expect(checkOrigin({ ...own, host: 'LOCALHOST:4242' }, options)).toBeNull();
  });

  it('accepts the dashboard itself', () => {
    expect(
      checkOrigin(
        { host: '127.0.0.1:4242', origin: 'http://127.0.0.1:4242', fetchSite: 'same-origin' },
        options,
      ),
    ).toBeNull();
    expect(checkOrigin({ ...own, fetchSite: 'none' }, options)).toBeNull();
  });

  it('refuses a rebound domain, another port and a missing Host', () => {
    for (const host of ['evil.example', 'evil.example:4242', '127.0.0.1:4243', '127.0.0.1', '']) {
      expect(checkOrigin({ ...own, host }, options)).toBe('host');
    }
    expect(checkOrigin({ ...own, host: undefined }, options)).toBe('host');
  });

  it('refuses a Host that only starts or ends like the real one', () => {
    for (const host of ['127.0.0.1:4242.evil.example', 'evil-127.0.0.1:4242', '[::1]:4242']) {
      expect(checkOrigin({ ...own, host }, options)).toBe('host');
    }
  });

  it('refuses any other origin, including an opaque one and https', () => {
    for (const origin of [
      'https://evil.example',
      'http://localhost:3000',
      'https://127.0.0.1:4242',
      'null',
    ]) {
      expect(checkOrigin({ ...own, origin }, options)).toBe('origin');
    }
  });

  it('refuses a request a browser marks as coming from another site or port', () => {
    for (const fetchSite of ['cross-site', 'same-site', 'something-new']) {
      expect(checkOrigin({ ...own, fetchSite }, options)).toBe('cross-site');
    }
  });

  it('accepts an extra origin only when it is listed', () => {
    const fromDev: RequestOrigin = {
      host: '127.0.0.1:4242',
      origin: 'http://localhost:5173',
      fetchSite: 'same-site',
    };
    expect(checkOrigin(fromDev, options)).toBe('origin');
    expect(
      checkOrigin(fromDev, { port: 4242, extraOrigins: ['http://localhost:5173'] }),
    ).toBeNull();
  });
});

describe('localOnly', () => {
  const app = new Hono().use(localOnly(options)).get('/thing', (c) => c.text('ok'));
  const get = (headers: Record<string, string>) =>
    app.request('http://127.0.0.1:4242/thing', { headers });

  it('lets a local request through', async () => {
    const response = await get({ host: '127.0.0.1:4242' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
  });

  it('answers 403 with the reason, and nothing from the route', async () => {
    const response = await get({ host: 'evil.example' });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'forbidden', reason: 'host' });
  });

  it('never grants another origin access to a response', async () => {
    const response = await get({ host: '127.0.0.1:4242', origin: 'https://evil.example' });
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });
});
