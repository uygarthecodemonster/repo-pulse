import { describe, expect, it } from 'vitest';
import {
  CHAT_VARIABLE,
  readCredentials,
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
