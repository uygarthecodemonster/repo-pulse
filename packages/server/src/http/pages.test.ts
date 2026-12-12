import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { createApp } from './app.js';
import { quietLive } from './live.test-support.js';
import { fileFor, NOT_BUILT } from './pages.js';

const outside = mkdtempSync(path.join(tmpdir(), 'repo-pulse-pages-'));
const web = path.join(outside, 'web');
mkdirSync(path.join(web, 'assets'), { recursive: true });
writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>repo-pulse</title>');
writeFileSync(path.join(web, 'assets', 'index-abc123.js'), 'console.log(1)');
writeFileSync(path.join(web, 'assets', 'font-abc123.woff2'), 'font');
writeFileSync(path.join(web, 'manifest.webmanifest'), '{}');
writeFileSync(path.join(web, 'notes.exe'), 'no');
writeFileSync(path.join(outside, 'secret.txt'), 'outside the page');
afterAll(() => {
  rmSync(outside, { recursive: true, force: true });
});

const LOCAL = { host: '127.0.0.1:4242' };
const app = (webDir: string | null = web) =>
  createApp({ db: openDatabase(':memory:'), port: 4242, version: '1', live: quietLive(), webDir });
const get = (route: string, webDir?: string | null) =>
  app(webDir).request(route, { headers: LOCAL });

describe('the page', () => {
  it('is served at the root, with the security headers, and is always checked for a newer build', async () => {
    const response = await get('/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(await response.text()).toContain('<title>repo-pulse</title>');
  });

  it('is served for the address of any view', async () => {
    for (const route of [
      '/repos',
      '/repos/tidewater/harbor-web',
      '/repos/tidewater/harbor.js',
      '/repos/rowan-vale/rowan-vale.github.io',
      '/activity?kind=push',
      '/stats/',
    ]) {
      const response = await get(route);
      expect([route, response.status]).toEqual([route, 200]);
      expect(await response.text()).toContain('<title>repo-pulse</title>');
    }
  });

  it('serves built files with their type, and lets the browser keep the hashed ones', async () => {
    const script = await get('/assets/index-abc123.js');
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(script.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await script.text()).toBe('console.log(1)');
    expect((await get('/assets/font-abc123.woff2')).headers.get('content-type')).toBe('font/woff2');
    const manifest = await get('/manifest.webmanifest');
    expect(manifest.headers.get('content-type')).toBe('application/manifest+json; charset=utf-8');
    expect(manifest.headers.get('cache-control')).toBe('no-cache');
  });

  it('answers 404 for a file that is missing, is a folder, or is of a kind it does not serve', async () => {
    for (const route of ['/assets/missing.js', '/assets.js', '/notes.exe', '/index.html/x.css']) {
      const response = await get(route);
      expect([route, response.status]).toEqual([route, 404]);
      expect(await response.json()).toEqual({ error: 'not_found' });
    }
  });

  it('never serves a file from outside its folder', async () => {
    const attempts = [
      '/../secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/assets/..%2f..%2fsecret.txt',
      '/..%5csecret.txt',
      '/assets/%2e%2e/%2e%2e/secret.txt',
      '/%00/secret.txt',
      '/%E0%A4%A/secret.txt',
    ];
    for (const route of attempts) {
      const response = await get(route);
      expect(await response.text()).not.toContain('outside the page');
    }
  });

  it('leaves the API alone', async () => {
    const response = await get('/api/v1/nothing');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
    expect((await get('/api/v1/meta')).status).toBe(200);
  });

  it('still refuses another site', async () => {
    const response = await app().request('/', {
      headers: { ...LOCAL, origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });

  it('says so when the page has not been built', async () => {
    for (const dir of [null, path.join(outside, 'nothing-here')]) {
      const response = await get('/', dir);
      expect(response.status).toBe(503);
      expect(await response.text()).toBe(NOT_BUILT);
    }
    expect((await get('/api/v1/meta', null)).status).toBe(200);
  });
});

describe('fileFor', () => {
  const root = path.join(outside, 'web');
  it('maps a request path to a file inside the folder', () => {
    expect(fileFor(root, '/assets/a.js')).toBe(path.join(root, 'assets', 'a.js'));
    expect(fileFor(root, '/assets/./b/../a.js')).toBe(path.join(root, 'assets', 'a.js'));
  });

  it('is null for anything that leaves the folder or is not a plain path', () => {
    expect(fileFor(root, '/')).toBeNull();
    expect(fileFor(root, '/..')).toBeNull();
    expect(fileFor(root, '/a\\..\\..\\secret.txt')).toBeNull();
    expect(fileFor(root, '/%00')).toBeNull();
    expect(fileFor(root, '/%')).toBeNull();
  });
});
