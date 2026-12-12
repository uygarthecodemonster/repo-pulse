import { execFile } from 'node:child_process';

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

const runCommand: ReadCommand = (program, args) =>
  new Promise((resolve) => {
    execFile(
      program,
      [...args],
      { timeout: 15_000, windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 },
      (error, stdout) => {
        resolve(error === null ? stdout : null);
      },
    );
  });

/**
 * Reads a generic credential from the Windows Credential Manager. There is
 * no command that prints one, so PowerShell calls the system's own
 * `CredRead`. The name is one of ours and holds nothing to escape.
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

/** How one value is read from the credential store of each operating system. */
function storeCommand(
  platform: NodeJS.Platform,
  account: string,
): { program: string; args: string[] } | null {
  switch (platform) {
    case 'win32':
      return {
        program: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          windowsScript(`${STORE_SERVICE}:${account}`),
        ],
      };
    case 'darwin':
      return {
        program: 'security',
        args: ['find-generic-password', '-s', STORE_SERVICE, '-a', account, '-w'],
      };
    case 'linux':
      return {
        program: 'secret-tool',
        args: ['lookup', 'service', STORE_SERVICE, 'account', account],
      };
    default:
      return null;
  }
}

export interface CredentialSource {
  env: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
  run?: ReadCommand;
}

/**
 * The bot's token and chat: from the environment, and for whichever of the
 * two is not there, from the credential store of the operating system.
 * They are never read from the configuration file and never written
 * anywhere. Null when either is missing.
 */
export async function readCredentials({
  env,
  platform = process.platform,
  run = runCommand,
}: CredentialSource): Promise<TelegramCredentials | null> {
  const value = async (variable: string, account: string): Promise<string | null> => {
    const fromEnv = env[variable]?.trim();
    if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
    const command = storeCommand(platform, account);
    if (command === null) return null;
    const found = (await run(command.program, command.args))?.trim();
    return found === undefined || found === '' ? null : found;
  };
  const token = await value(TOKEN_VARIABLE, STORE_TOKEN);
  if (token === null) return null;
  const chat = await value(CHAT_VARIABLE, STORE_CHAT);
  return chat === null ? null : { token, chat };
}
