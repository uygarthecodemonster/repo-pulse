// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure, apiUrl, getJson, postJson } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

const respond = (status: number, body: unknown) =>
  vi.fn(() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    ),
  );

describe('apiUrl', () => {
  it('adds only the parameters that have a value', () => {
    expect(apiUrl('/overview')).toBe('/api/v1/overview');
    expect(
      apiUrl('/activity', {
        repo: 'tidewater/harbor-web',
        kind: '',
        me: true,
        limit: 50,
        x: null,
        y: undefined,
        z: false,
      }),
    ).toBe('/api/v1/activity?repo=tidewater%2Fharbor-web&me=1&limit=50');
  });
});

describe('getJson', () => {
  it('reads the body of a successful answer', async () => {
    const fetch = respond(200, { needs: [] });
    vi.stubGlobal('fetch', fetch);
    expect(await getJson('/needs', { repo: 'a/b' })).toEqual({ needs: [] });
    expect(fetch).toHaveBeenCalledWith('/api/v1/needs?repo=a%2Fb', undefined);
  });

  it('fails with the server’s own code', async () => {
    vi.stubGlobal('fetch', respond(404, { error: 'not_found' }));
    await expect(getJson('/repos/no/such')).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    });
  });

  it('fails as internal when the answer is not the server’s', async () => {
    vi.stubGlobal('fetch', respond(502, '<html>Bad gateway</html>'));
    await expect(getJson('/overview')).rejects.toMatchObject({ status: 502, code: 'internal' });
  });

  it('says so when the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const failure = await getJson('/overview').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect(failure).toMatchObject({
      status: 0,
      code: 'unreachable',
      message: 'repo-pulse is not answering',
    });
  });
});

describe('postJson', () => {
  it('sends JSON', async () => {
    // An answer without content may not have a body at all.
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetch);
    await postJson('/needs/dismiss', { id: 'conflict:PR_1' });
    expect(fetch).toHaveBeenCalledWith('/api/v1/needs/dismiss', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"id":"conflict:PR_1"}',
    });
  });
});
