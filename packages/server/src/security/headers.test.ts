import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS, securityHeaders } from './headers.js';

const app = new Hono()
  .use(securityHeaders())
  .get('/', (c) => c.html('<p>page</p>'))
  .get('/api/v1/thing', (c) => c.json({ ok: true }))
  .get('/api/v1/refused', (c) => c.json({ error: 'forbidden' }, 403))
  .get('/api/v1/broken', () => {
    throw new Error('boom');
  });

describe('securityHeaders', () => {
  it('sets every header on a page', async () => {
    const response = await app.request('/');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
    expect(response.headers.get('cache-control')).toBeNull();
  });

  it('keeps API responses out of the browser cache', async () => {
    const response = await app.request('/api/v1/thing');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
  });

  it('covers refusals, missing pages and errors too', async () => {
    for (const path of ['/api/v1/refused', '/api/v1/missing', '/api/v1/broken']) {
      const response = await app.request(path);
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });
});

describe('the content security policy', () => {
  it('allows nothing from another origin and no inline code', () => {
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/https?:|\*|unsafe/);
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });
});
