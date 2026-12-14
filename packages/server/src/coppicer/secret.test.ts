import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { ReadCommand } from '../telegram/credentials.js';
import {
  COPPICER_TOKEN_VARIABLE,
  coppicerTokenReader,
  MISSING_RECHECK_MS,
  readCoppicerToken,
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

describe('readCoppicerToken', () => {
  it('takes the token from its variable, and asks the store nothing', async () => {
    const { run, calls } = store({});
    const found = await readCoppicerToken({
      env: { [COPPICER_TOKEN_VARIABLE]: ` ${TOKEN}\n` },
      platform: 'linux',
      run,
    });
    expect(found?.from).toBe('environment');
    expect(found?.token.reveal()).toBe(TOKEN);
    expect(calls).toEqual([]);
  });

  it('takes it from its own account in the store when the variable is not set', async () => {
    const { run, calls } = store({ 'coppicer-token': TOKEN });
    const found = await readCoppicerToken({ env: {}, platform: 'linux', run });
    expect(found?.from).toBe('store');
    expect(found?.token.reveal()).toBe(TOKEN);
    expect(calls).toEqual([
      {
        program: 'secret-tool',
        args: ['lookup', 'service', 'repo-pulse', 'account', 'coppicer-token'],
      },
    ]);
  });

  it('never shows the token by accident', async () => {
    const found = await readCoppicerToken({ env: { [COPPICER_TOKEN_VARIABLE]: TOKEN } });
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
        await readCoppicerToken({
          env: { [COPPICER_TOKEN_VARIABLE]: value },
          platform: 'linux',
          run,
        }),
        value,
      ).toBeNull();
    }
    expect(
      await readCoppicerToken({ env: { [COPPICER_TOKEN_VARIABLE]: 'x'.repeat(512) } }),
    ).not.toBeNull();
  });

  it('is null when there is a token in neither place', async () => {
    const { run } = store({});
    expect(await readCoppicerToken({ env: {}, platform: 'linux', run })).toBeNull();
    expect(await readCoppicerToken({ env: {}, platform: 'aix', run })).toBeNull();
  });

  it('reads Coppicer’s names, and not the ones it had as Conductor', async () => {
    // Named here, not by the constants, so the check does not trust the code it checks.
    const found = await readCoppicerToken({ env: { REPO_PULSE_COPPICER_TOKEN: TOKEN } });
    expect(found?.from).toBe('environment');

    // No token could have been issued under the old names, so none is kept alive by reading them.
    const { run, calls } = store({ 'conductor-token': TOKEN });
    const old = await readCoppicerToken({
      env: { REPO_PULSE_CONDUCTOR_TOKEN: TOKEN },
      platform: 'linux',
      run,
    });
    expect(old).toBeNull();
    expect(calls).toEqual([
      {
        program: 'secret-tool',
        args: ['lookup', 'service', 'repo-pulse', 'account', 'coppicer-token'],
      },
    ]);
  });
});

describe('coppicerTokenReader', () => {
  it('asks the store once, and keeps the token it found', async () => {
    const { run, calls } = store({ 'coppicer-token': TOKEN });
    const reader = coppicerTokenReader({ env: {}, platform: 'linux', run });
    for (let round = 0; round < 3; round += 1) {
      expect((await reader.read())?.token.reveal()).toBe(TOKEN);
    }
    expect(calls).toHaveLength(1);
  });

  it('looks again for a missing token only every 10 minutes', async () => {
    const values: Record<string, string | null> = { 'coppicer-token': null };
    const { run, calls } = store(values);
    let at = new Date('2026-12-12T14:00:00.000Z').getTime();
    const reader = coppicerTokenReader({ env: {}, platform: 'linux', run }, () => new Date(at));
    expect(await reader.read()).toBeNull();
    values['coppicer-token'] = TOKEN;
    at += MISSING_RECHECK_MS - 1;
    expect(await reader.read()).toBeNull();
    expect(calls).toHaveLength(1);
    at += 1;
    expect((await reader.read())?.from).toBe('store');
    expect(calls).toHaveLength(2);
  });

  it('looks again at once after it is told to forget', async () => {
    const values: Record<string, string | null> = { 'coppicer-token': TOKEN };
    const { run, calls } = store(values);
    const reader = coppicerTokenReader({ env: {}, platform: 'linux', run }, () => new Date(0));
    await reader.read();
    values['coppicer-token'] = 'another-made-up-token';
    reader.forget();
    expect((await reader.read())?.token.reveal()).toBe('another-made-up-token');
    expect(calls).toHaveLength(2);
  });
});
