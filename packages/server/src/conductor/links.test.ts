import { describe, expect, it } from 'vitest';
import { linkOr, PAGES, resolveLink } from './links.js';

const BASE = 'http://127.0.0.1:3000';

describe('resolveLink', () => {
  it('keeps a link to the configured Conductor', () => {
    expect(resolveLink('http://127.0.0.1:3000/attention/ap-118', BASE)).toBe(
      'http://127.0.0.1:3000/attention/ap-118',
    );
    expect(resolveLink('http://127.0.0.1:3000/missions/m-1?tab=team#agents', BASE)).toBe(
      'http://127.0.0.1:3000/missions/m-1?tab=team#agents',
    );
  });

  it('takes a path as a page of the configured Conductor', () => {
    expect(resolveLink('/missions/m-7f3a', BASE)).toBe('http://127.0.0.1:3000/missions/m-7f3a');
    expect(resolveLink('missions/m-7f3a/result', BASE)).toBe(
      'http://127.0.0.1:3000/missions/m-7f3a/result',
    );
  });

  it('takes any name of this machine on the same port, and rebuilds it on the configured one', () => {
    expect(resolveLink('http://localhost:3000/attention/ap-1', BASE)).toBe(
      'http://127.0.0.1:3000/attention/ap-1',
    );
    expect(resolveLink('http://[::1]:3000/attention/ap-1', BASE)).toBe(
      'http://127.0.0.1:3000/attention/ap-1',
    );
    expect(resolveLink('http://127.0.0.1:3000/missions/m-1', 'http://localhost:3000')).toBe(
      'http://localhost:3000/missions/m-1',
    );
    expect(resolveLink('https://127.0.0.1:3000/missions/m-1', BASE)).toBe(
      'http://127.0.0.1:3000/missions/m-1',
    );
    expect(resolveLink('http://127.0.0.1/missions/m-1', 'http://127.0.0.1:80')).toBe(
      'http://127.0.0.1/missions/m-1',
    );
    expect(resolveLink('https://localhost/missions/m-1', 'https://127.0.0.1:443')).toBe(
      'https://127.0.0.1/missions/m-1',
    );
  });

  it('refuses a link anywhere else, or one that is not an address', () => {
    for (const link of [
      'http://127.0.0.1:3001/missions/m-1',
      'http://127.0.0.1/missions/m-1',
      'http://example.com:3000/missions/m-1',
      '//example.com/missions/m-1',
      'http://127.0.0.2:3000/missions/m-1',
      'http://user:secret@127.0.0.1:3000/missions/m-1',
      'http://user@127.0.0.1:3000/missions/m-1',
      'javascript:alert(1)',
      'data:text/html,<p>hi</p>',
      'file:///etc/passwd',
      'ftp://127.0.0.1:3000/missions',
      'http://[::1',
      `/${'a'.repeat(3000)}`,
      '',
      '  ',
      '#',
      '#top',
      '?a=1',
      '/',
      'http://127.0.0.1:3000',
    ]) {
      expect(resolveLink(link, BASE), link).toBeNull();
    }
    for (const value of [null, undefined, 42, {}, ['/missions/m-1']]) {
      expect(resolveLink(value, BASE)).toBeNull();
    }
    expect(resolveLink('/missions/m-1', 'not an address')).toBeNull();
  });
});

describe('linkOr', () => {
  it('falls back to the fixed page of the object when the link is not usable', () => {
    expect(linkOr('http://example.com/x', BASE, PAGES.attention('ap-1'))).toBe(
      'http://127.0.0.1:3000/attention/ap-1',
    );
    expect(linkOr(undefined, BASE, PAGES.mission('m-1'))).toBe(
      'http://127.0.0.1:3000/missions/m-1',
    );
    expect(linkOr(null, BASE, PAGES.agent('m-1', 'a-2'))).toBe(
      'http://127.0.0.1:3000/missions/m-1/agents/a-2',
    );
    expect(linkOr(7, BASE, PAGES.result('m-1'))).toBe('http://127.0.0.1:3000/missions/m-1/result');
    expect(linkOr('', BASE, PAGES.attention('ap-1'))).toBe('http://127.0.0.1:3000/attention/ap-1');
    expect(linkOr('/attention/ap-9', BASE, PAGES.attention('ap-1'))).toBe(
      'http://127.0.0.1:3000/attention/ap-9',
    );
  });

  it('gives Conductor’s front page on the configured address, as it is written', () => {
    expect(linkOr(null, BASE, PAGES.front())).toBe('http://127.0.0.1:3000/');
    expect(linkOr(null, 'http://localhost:3000', PAGES.front())).toBe('http://localhost:3000/');
  });
});
