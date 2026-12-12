import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { resolveToken, Secret } from './token.js';

const VALUE = 'synthetic-value-for-tests';

describe('Secret', () => {
  const secret = new Secret(VALUE);

  it('gives up its value only when asked to reveal it', () => {
    expect(secret.reveal()).toBe(VALUE);
  });

  it('never shows the value when printed, logged, joined or serialised', () => {
    const shown = [
      String(secret),
      [secret, secret].join(' '),
      'token: ' + (secret as unknown as string),
      JSON.stringify(secret),
      JSON.stringify({ nested: { secret } }),
      inspect(secret),
      inspect({ deep: [secret] }, { depth: 5 }),
      new Error(`failed with ${secret.toString()}`).message,
      Object.keys(secret).join(','),
      JSON.stringify(Object.entries(secret)),
    ];
    for (const text of shown) expect(text).not.toContain(VALUE);
    expect(String(secret)).toBe('[redacted]');
  });
});

describe('resolveToken', () => {
  const none = () => Promise.resolve(null);

  it('prefers the GitHub CLI', async () => {
    const resolved = await resolveToken({
      env: { GITHUB_TOKEN: 'from-env' },
      runGh: () => Promise.resolve(`${VALUE}\r\n`),
    });
    expect(resolved?.source).toBe('gh');
    expect(resolved?.token.reveal()).toBe(VALUE);
  });

  it('falls back to GITHUB_TOKEN', async () => {
    const resolved = await resolveToken({ env: { GITHUB_TOKEN: ` ${VALUE} ` }, runGh: none });
    expect(resolved?.source).toBe('environment');
    expect(resolved?.token.reveal()).toBe(VALUE);
  });

  it('returns null when there is no token anywhere', async () => {
    expect(await resolveToken({ env: {}, runGh: none })).toBeNull();
    expect(
      await resolveToken({ env: { GITHUB_TOKEN: '   ' }, runGh: () => Promise.resolve('') }),
    ).toBeNull();
  });

  it('does not take a message for a token', async () => {
    const resolved = await resolveToken({
      env: {},
      runGh: () => Promise.resolve('no oauth token found for github.com'),
    });
    expect(resolved).toBeNull();
  });

  it('asks the real GitHub CLI without failing, whether or not it is installed', async () => {
    const resolved = await resolveToken({ env: {} });
    expect(resolved === null || resolved.source === 'gh').toBe(true);
    // On a signed-in machine this is a real token, so it must never be an argument of
    // an assertion: a failing assertion prints its arguments.
    const leaked = resolved !== null && inspect(resolved).includes(resolved.token.reveal());
    expect(leaked).toBe(false);
  });
});
