import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { ReadCommand } from '../telegram/credentials.js';
import {
  CONDUCTOR_TOKEN_VARIABLE,
  conductorTokenReader,
  MISSING_RECHECK_MS,
  readConductorToken,
} from './secret.js';

const TOKEN = 'made-up-read-token-0123';

/** A credential store that answers from a table and counts what it was asked. */
function store(values: Record<string, string | null>) {
  const calls: { program: string; args: readonly string[] }[] = [];
  const run: ReadCommand = (program, args) => {
    calls.push({ program, args });
    const account = Object.keys(values).find((name) => args.join(' ').includes(name));
    return Promise.resolve(account === undefined ? null : (values[account] ?? null));
  };
  return { run, calls };
}

describe('readConductorToken', () => {
  it('takes the token from its variable, and asks the store nothing', async () => {
    const { run, calls } = store({});
    const found = await readConductorToken({
      env: { [CONDUCTOR_TOKEN_VARIABLE]: ` ${TOKEN}\n` },
      platform: 'linux',
      run,
    });
    expect(found?.from).toBe('environment');
    expect(found?.token.reveal()).toBe(TOKEN);
    expect(calls).toEqual([]);
  });

  it('takes it from its own account in the store when the variable is not set', async () => {
    const { run, calls } = store({ 'conductor-token': TOKEN });
    const found = await readConductorToken({ env: {}, platform: 'linux', run });
    expect(found?.from).toBe('store');
    expect(found?.token.reveal()).toBe(TOKEN);
    expect(calls).toEqual([
      {
        program: 'secret-tool',
        args: ['lookup', 'service', 'repo-pulse', 'account', 'conductor-token'],
      },
    ]);
  });

  it('never shows the token by accident', async () => {
    const found = await readConductorToken({ env: { [CONDUCTOR_TOKEN_VARIABLE]: TOKEN } });
    const shown = [String(found?.token), JSON.stringify(found), inspect(found)].join(' ');
    expect(shown).not.toContain(TOKEN);
    expect(shown).toContain('[redacted]');
  });

  it('takes a token that cannot go in a header as no token', async () => {
    for (const value of [
      'two words',
      'caf\u00e9',
      `${TOKEN}\r\nX-Other: 1`,
      'x'.repeat(513),
      'tab\tinside',
    ]) {
      const { run } = store({});
      expect(
        await readConductorToken({
          env: { [CONDUCTOR_TOKEN_VARIABLE]: value },
          platform: 'linux',
          run,
        }),
        value,
      ).toBeNull();
    }
    expect(
      await readConductorToken({ env: { [CONDUCTOR_TOKEN_VARIABLE]: 'x'.repeat(512) } }),
    ).not.toBeNull();
  });

  it('is null when there is a token in neither place', async () => {
    const { run } = store({});
    expect(await readConductorToken({ env: {}, platform: 'linux', run })).toBeNull();
    expect(await readConductorToken({ env: {}, platform: 'aix', run })).toBeNull();
  });
});

describe('conductorTokenReader', () => {
  it('asks the store once, and keeps the token it found', async () => {
    const { run, calls } = store({ 'conductor-token': TOKEN });
    const reader = conductorTokenReader({ env: {}, platform: 'linux', run });
    for (let round = 0; round < 3; round += 1) {
      expect((await reader.read())?.token.reveal()).toBe(TOKEN);
    }
    expect(calls).toHaveLength(1);
  });

  it('looks again for a missing token only every 10 minutes', async () => {
    const values: Record<string, string | null> = { 'conductor-token': null };
    const { run, calls } = store(values);
    let at = new Date('2026-12-12T14:00:00.000Z').getTime();
    const reader = conductorTokenReader({ env: {}, platform: 'linux', run }, () => new Date(at));
    expect(await reader.read()).toBeNull();
    values['conductor-token'] = TOKEN;
    at += MISSING_RECHECK_MS - 1;
    expect(await reader.read()).toBeNull();
    expect(calls).toHaveLength(1);
    at += 1;
    expect((await reader.read())?.from).toBe('store');
    expect(calls).toHaveLength(2);
  });

  it('looks again at once after it is told to forget', async () => {
    const values: Record<string, string | null> = { 'conductor-token': TOKEN };
    const { run, calls } = store(values);
    const reader = conductorTokenReader({ env: {}, platform: 'linux', run }, () => new Date(0));
    await reader.read();
    values['conductor-token'] = 'another-made-up-token';
    reader.forget();
    expect((await reader.read())?.token.reveal()).toBe('another-made-up-token');
    expect(calls).toHaveLength(2);
  });
});
