import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inspect } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { busyUntilEnded, endingAtOnce, stopHolder } from '../git/late-end.test-support.js';
import { readToken, resolveToken, Secret } from './token.js';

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

describe('readToken', () => {
  const node = process.execPath;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-token-'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it('keeps the token of a program whose end is seen only after its time ran out', async () => {
    const marker = path.join(dir, 'signed-in');
    const read = readToken(node, endingAtOnce(marker, { code: 0, prints: `${VALUE}\n` }), 1);
    busyUntilEnded(marker);
    expect(await read).toBe(`${VALUE}\n`);
  });

  it('reads a program that takes too long as no token', async () => {
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    expect(await readToken(node, ['-e', 'setInterval(() => {}, 1000)'], 200)).toBeNull();
  });

  it('reads a program whose output had to be let go of as no token, though it ended well', async () => {
    const marker = path.join(dir, 'held');
    const args = endingAtOnce(marker, { code: 0, prints: `${VALUE}\n`, holdOutputMs: 15_000 });
    const read = readToken(node, args, 1);
    try {
      busyUntilEnded(marker);
      // What it printed may be cut short, so it is not taken for a token.
      expect(await read).toBeNull();
    } finally {
      stopHolder(marker);
    }
  });
});
