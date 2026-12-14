import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { busyUntilEnded, endingAtOnce } from '../git/late-end.test-support.js';
import {
  CHAT_VARIABLE,
  readCredentials,
  readOutput,
  readSecret,
  storeOf,
  TOKEN_VARIABLE,
  windowsScript,
  type ReadCommand,
} from './credentials.js';

/** A credential store that answers from a table and remembers what it was asked. */
function store(values: Record<string, string | null>) {
  const calls: { program: string; args: readonly string[] }[] = [];
  const run: ReadCommand = (program, args) => {
    calls.push({ program, args });
    const account = Object.keys(values).find((name) => args.join(' ').includes(name));
    return Promise.resolve(account === undefined ? null : (values[account] ?? null));
  };
  return { run, calls };
}

describe('readSecret', () => {
  it('takes a set variable from the environment, trimmed, and asks the store nothing', async () => {
    const { run, calls } = store({ 'some-secret': 'from-store' });
    expect(
      await readSecret(
        { env: { SOME_SECRET: '  from-env\n' }, platform: 'linux', run },
        'SOME_SECRET',
        'some-secret',
      ),
    ).toEqual({ value: 'from-env', from: 'environment' });
    expect(calls).toEqual([]);
  });

  it('asks the store for its own account when the variable is unset or blank', async () => {
    for (const env of [{}, { SOME_SECRET: '' }, { SOME_SECRET: ' \t ' }]) {
      const { run, calls } = store({ 'some-secret': ' from-store\n' });
      expect(
        await readSecret({ env, platform: 'linux', run }, 'SOME_SECRET', 'some-secret'),
      ).toEqual({ value: 'from-store', from: 'store' });
      expect(calls).toEqual([
        {
          program: 'secret-tool',
          args: ['lookup', 'service', 'repo-pulse', 'account', 'some-secret'],
        },
      ]);
    }
  });

  it('reads only the variable and the account it is given', async () => {
    const { run, calls } = store({ 'telegram-token': 'not-this-one' });
    expect(
      await readSecret(
        { env: { [TOKEN_VARIABLE]: 'not-this-either' }, platform: 'darwin', run },
        'OTHER_SECRET',
        'other-secret',
      ),
    ).toBeNull();
    expect(calls).toEqual([
      {
        program: 'security',
        args: ['find-generic-password', '-s', 'repo-pulse', '-a', 'other-secret', '-w'],
      },
    ]);
  });

  it('is null when the store has nothing, only white space, or cannot be asked', async () => {
    const empty = store({ 'some-secret': '  \n' });
    expect(
      await readSecret(
        { env: {}, platform: 'win32', run: empty.run },
        'SOME_SECRET',
        'some-secret',
      ),
    ).toBeNull();
    expect(empty.calls[0]?.args[3]).toBe(windowsScript('repo-pulse:some-secret'));

    const failed = store({});
    expect(
      await readSecret(
        { env: {}, platform: 'linux', run: failed.run },
        'SOME_SECRET',
        'some-secret',
      ),
    ).toBeNull();
    expect(failed.calls).toHaveLength(1);

    const unknown = store({ 'some-secret': 'there' });
    expect(
      await readSecret(
        { env: {}, platform: 'freebsd', run: unknown.run },
        'SOME_SECRET',
        'some-secret',
      ),
    ).toBeNull();
    expect(unknown.calls).toEqual([]);
  });

  it('refuses an account that is not a plain name of ours, before any program runs', async () => {
    for (const account of ["x'; whoami; '", 'Some-Secret', 'some secret', '', 'a:b']) {
      const { run, calls } = store({});
      await expect(
        readSecret({ env: { SOME_SECRET: 'set' }, platform: 'win32', run }, 'SOME_SECRET', account),
      ).rejects.toThrow('Not an account name of repo-pulse.');
      expect(calls).toEqual([]);
    }
  });
});

describe('readCredentials', () => {
  it('takes the token and the chat from the environment, and asks nothing else', async () => {
    const { run, calls } = store({});
    expect(
      await readCredentials({
        env: { [TOKEN_VARIABLE]: ' 123:abc ', [CHAT_VARIABLE]: '-100200' },
        platform: 'linux',
        run,
      }),
    ).toEqual({ token: '123:abc', chat: '-100200' });
    expect(calls).toEqual([]);
  });

  it('reads what the environment does not have from the credential store', async () => {
    const { run, calls } = store({ 'telegram-token': '123:abc\n', 'telegram-chat': '4242' });
    expect(await readCredentials({ env: { [CHAT_VARIABLE]: '' }, platform: 'linux', run })).toEqual(
      { token: '123:abc', chat: '4242' },
    );
    expect(calls).toEqual([
      {
        program: 'secret-tool',
        args: ['lookup', 'service', 'repo-pulse', 'account', 'telegram-token'],
      },
      {
        program: 'secret-tool',
        args: ['lookup', 'service', 'repo-pulse', 'account', 'telegram-chat'],
      },
    ]);

    const mixed = store({ 'telegram-chat': '4242' });
    expect(
      await readCredentials({
        env: { [TOKEN_VARIABLE]: '123:abc' },
        platform: 'linux',
        run: mixed.run,
      }),
    ).toEqual({ token: '123:abc', chat: '4242' });
    expect(mixed.calls).toHaveLength(1);
  });

  it('asks the keychain on macOS and the Credential Manager on Windows', async () => {
    const mac = store({ 'telegram-token': 't', 'telegram-chat': 'c' });
    await readCredentials({ env: {}, platform: 'darwin', run: mac.run });
    expect(mac.calls[0]).toEqual({
      program: 'security',
      args: ['find-generic-password', '-s', 'repo-pulse', '-a', 'telegram-token', '-w'],
    });

    const windows = store({ 'telegram-token': 't', 'telegram-chat': 'c' });
    expect(await readCredentials({ env: {}, platform: 'win32', run: windows.run })).toEqual({
      token: 't',
      chat: 'c',
    });
    expect(windows.calls[0]?.program).toBe('powershell.exe');
    expect(windows.calls[0]?.args.slice(0, 3)).toEqual([
      '-NoProfile',
      '-NonInteractive',
      '-Command',
    ]);
    expect(windows.calls[0]?.args[3]).toBe(windowsScript('repo-pulse:telegram-token'));
    expect(windowsScript('repo-pulse:telegram-chat')).toContain(
      "[RepoPulseCredential]::Read('repo-pulse:telegram-chat')",
    );
  });

  it('is null when the token or the chat is nowhere, and does not look for a chat without a token', async () => {
    const none = store({});
    expect(await readCredentials({ env: {}, platform: 'linux', run: none.run })).toBeNull();
    expect(none.calls).toHaveLength(1);

    const half = store({ 'telegram-token': '123:abc', 'telegram-chat': '  ' });
    expect(await readCredentials({ env: {}, platform: 'linux', run: half.run })).toBeNull();
  });

  it('has no store to ask on a system it does not know', async () => {
    const { run, calls } = store({ 'telegram-token': 't' });
    expect(await readCredentials({ env: {}, platform: 'freebsd', run })).toBeNull();
    expect(calls).toEqual([]);
  });

  it('finds nothing where the program that reads the store is missing', async () => {
    // The real command runner, with a store that this machine may or may not have: either way no error.
    const found = await readCredentials({ env: { [TOKEN_VARIABLE]: 't' }, platform: 'aix' });
    expect(found).toBeNull();
  });
});

describe('readOutput', () => {
  const node = process.execPath;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-credentials-'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it('keeps what a program printed when its end is seen only after its time ran out', async () => {
    const marker = path.join(dir, 'stored');
    const read = readOutput(
      node,
      endingAtOnce(marker, { code: 0, prints: 'not-a-real-secret\n' }),
      1,
    );
    busyUntilEnded(marker);
    expect(await read).toBe('not-a-real-secret\n');
  });

  it('reads a program that takes too long as nothing', async () => {
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    expect(await readOutput(node, ['-e', 'setInterval(() => {}, 1000)'], 200)).toBeNull();
  });
});

describe('storeOf', () => {
  it('names the store of the systems it can read, and none for the rest', () => {
    expect(storeOf('win32')).toBe('windows');
    expect(storeOf('darwin')).toBe('mac');
    expect(storeOf('linux')).toBe('linux');
    expect(storeOf('freebsd')).toBeNull();
  });
});
