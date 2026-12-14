import type { CredentialStore } from '@repo-pulse/shared';
import { execTimed } from '../git/exec-timed.js';

/** The bot's token and the chat it writes to. Held in memory only, for as long as the program runs. */
export interface TelegramCredentials {
  token: string;
  chat: string;
}

/** The environment variables that hold them. */
export const TOKEN_VARIABLE = 'REPO_PULSE_TELEGRAM_TOKEN';
export const CHAT_VARIABLE = 'REPO_PULSE_TELEGRAM_CHAT';

/** Where they are in the credential store of the operating system. */
export const STORE_SERVICE = 'repo-pulse';
export const STORE_TOKEN = 'telegram-token';
export const STORE_CHAT = 'telegram-chat';

/** Runs a program and gives what it printed, or null when it failed or is not there. Nothing it prints is kept anywhere else. */
export type ReadCommand = (program: string, args: readonly string[]) => Promise<string | null>;

const runCommand: ReadCommand = (program, args) => readOutput(program, args, 15_000);

/**
 * Runs a program and returns what it printed, or null when it failed, could
 * not be found, took too long or printed more than 64 KiB. It has this
 * process's own environment: the programs that read the credential store
 * need the user's. Tests run another program with a shorter time.
 */
export async function readOutput(
  program: string,
  args: readonly string[],
  timeoutMs: number,
): Promise<string | null> {
  const { error, stdout, tooSlow } = await execTimed(program, args, {
    timeoutMs,
    maxBuffer: 64 * 1024,
  });
  // First: what a program that took too long printed may be cut short, even when it ended well.
  if (tooSlow) return null;
  return error === null ? stdout : null;
}

/**
 * Reads a generic credential from the Windows Credential Manager. There is
 * no command that prints one, so PowerShell calls the system's own
 * `CredRead`. The name goes into a quoted string as it is, which is safe
 * because `readSecret` takes only our own plain account names.
 */
export function windowsScript(target: string): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "$code = @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class RepoPulseCredential {',
    '  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]',
    '  private struct Credential {',
    '    public int Flags; public int Type; public string TargetName; public string Comment;',
    '    public long LastWritten; public int BlobSize; public IntPtr Blob; public int Persist;',
    '    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;',
    '  }',
    '  [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]',
    '  private static extern bool CredRead(string target, int type, int flags, out IntPtr credential);',
    '  [DllImport("advapi32.dll")]',
    '  private static extern void CredFree(IntPtr credential);',
    '  public static string Read(string target) {',
    '    IntPtr pointer;',
    '    if (!CredRead(target, 1, 0, out pointer)) return null;',
    '    try {',
    '      Credential found = (Credential)Marshal.PtrToStructure(pointer, typeof(Credential));',
    '      return found.BlobSize == 0 ? "" : Marshal.PtrToStringUni(found.Blob, found.BlobSize / 2);',
    '    } finally { CredFree(pointer); }',
    '  }',
    '}',
    "'@",
    'Add-Type -TypeDefinition $code',
    `$value = [RepoPulseCredential]::Read('${target}')`,
    'if ($null -eq $value) { exit 1 }',
    '[Console]::Out.Write($value)',
  ].join('\n');
}

/** The credential store of an operating system, or null on one whose store repo-pulse cannot read. */
export function storeOf(platform: NodeJS.Platform): CredentialStore | null {
  switch (platform) {
    case 'win32':
      return 'windows';
    case 'darwin':
      return 'mac';
    case 'linux':
      return 'linux';
    default:
      return null;
  }
}

/** How one value is read from the credential store of each operating system. */
function storeCommand(
  platform: NodeJS.Platform,
  account: string,
): { program: string; args: string[] } | null {
  switch (storeOf(platform)) {
    case 'windows':
      return {
        program: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          windowsScript(`${STORE_SERVICE}:${account}`),
        ],
      };
    case 'mac':
      return {
        program: 'security',
        args: ['find-generic-password', '-s', STORE_SERVICE, '-a', account, '-w'],
      };
    case 'linux':
      return {
        program: 'secret-tool',
        args: ['lookup', 'service', STORE_SERVICE, 'account', account],
      };
    case null:
      return null;
  }
}

/**
 * The shape of our own account names in the store: lower-case words joined
 * by hyphens. On Windows the name is put into a PowerShell script, where a
 * quote would end the string and the rest would run as code.
 */
const ACCOUNT_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface CredentialSource {
  env: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  run?: ReadCommand;
}

/** Where a secret was found, so a status can say so without ever showing it. */
export type SecretFrom = 'environment' | 'store';

/** One secret and where it was found. Held in memory only. */
export interface FoundSecret {
  value: string;
  from: SecretFrom;
}

/**
 * One secret: from the environment variable when it is set, else from the
 * given account in the credential store of the operating system. The store
 * is only asked when the environment has nothing, so a value set there wins
 * and costs no program run. Surrounding white space is dropped and an empty
 * value counts as none. Null when it is in neither place. The account must
 * be one of repo-pulse's own fixed names; anything else is a mistake in the
 * code and throws before any program runs.
 */
export async function readSecret(
  { env, platform = process.platform, run = runCommand }: CredentialSource,
  variable: string,
  account: string,
): Promise<FoundSecret | null> {
  if (!ACCOUNT_NAME.test(account)) throw new Error('Not an account name of repo-pulse.');
  const fromEnv = env[variable]?.trim();
  if (fromEnv !== undefined && fromEnv !== '') return { value: fromEnv, from: 'environment' };
  const command = storeCommand(platform, account);
  if (command === null) return null;
  const found = (await run(command.program, command.args))?.trim();
  return found === undefined || found === '' ? null : { value: found, from: 'store' };
}

/**
 * The bot's token and chat: from the environment, and for whichever of the
 * two is not there, from the credential store of the operating system.
 * They are never read from the configuration file and never written
 * anywhere. Null when either is missing.
 */
export async function readCredentials(
  source: CredentialSource,
): Promise<TelegramCredentials | null> {
  const token = await readSecret(source, TOKEN_VARIABLE, STORE_TOKEN);
  if (token === null) return null;
  const chat = await readSecret(source, CHAT_VARIABLE, STORE_CHAT);
  return chat === null ? null : { token: token.value, chat: chat.value };
}
