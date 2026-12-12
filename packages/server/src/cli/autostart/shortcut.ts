import path from 'node:path';
import type { Io } from '../io.js';
import { saidBy, type Outcome } from './autostart.js';

export const DEFAULT_HOTKEY = 'Ctrl+Alt+P';

const MODIFIERS = ['CTRL', 'ALT', 'SHIFT'] as const;

/**
 * A hotkey as Windows writes it into a shortcut, such as `CTRL+ALT+P`, or
 * null when the text is not one: it takes Ctrl or Alt, optionally Shift,
 * and one letter, digit or function key.
 */
export function parseHotkey(text: string): string | null {
  const parts = text
    .toUpperCase()
    .split('+')
    .map((part) => part.trim());
  const key = parts.pop() ?? '';
  const modifiers = MODIFIERS.filter((modifier) => parts.includes(modifier));
  const known = parts.every((part) => MODIFIERS.some((modifier) => modifier === part));
  const holds = modifiers.includes('CTRL') || modifiers.includes('ALT');
  if (!known || !holds || modifiers.length !== parts.length) return null;
  if (!/^([A-Z0-9]|F([1-9]|1[0-2]))$/.test(key)) return null;
  return [...modifiers, key].join('+');
}

/** The hotkey as people write it: `Ctrl+Alt+P`. */
export function hotkeyWords(hotkey: string): string {
  return hotkey
    .split('+')
    .map((part) =>
      part.length > 1 && !/^F\d+$/.test(part) ? part.charAt(0) + part.slice(1).toLowerCase() : part,
    )
    .join('+');
}

/** Where the shortcut lives: the user's own Start Menu, which needs no admin rights. */
export function shortcutFile(env: Readonly<Record<string, string | undefined>>): string | null {
  const appData = env['APPDATA'];
  if (!appData) return null;
  return path.win32.join(
    appData,
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    'repo-pulse.lnk',
  );
}

/**
 * What the shortcut starts: a browser that can show the dashboard in a
 * window of its own, Edge first because every Windows has it, or else
 * whatever opens web addresses.
 */
export function appWindow(io: Io, url: string): { target: string; args: string; own: boolean } {
  const { env } = io.environment;
  const under = (base: string | undefined, ...rest: string[]) =>
    base ? [path.win32.join(base, ...rest)] : [];
  const edge = ['Microsoft', 'Edge', 'Application', 'msedge.exe'];
  const chrome = ['Google', 'Chrome', 'Application', 'chrome.exe'];
  const browsers = [
    ...under(env['ProgramFiles(x86)'], ...edge),
    ...under(env['ProgramFiles'], ...edge),
    ...under(env['ProgramFiles'], ...chrome),
    ...under(env['ProgramFiles(x86)'], ...chrome),
    ...under(env['LOCALAPPDATA'], ...chrome),
  ];
  const browser = browsers.find((file) => io.files.exists(file));
  if (browser !== undefined) return { target: browser, args: `--app=${url}`, own: true };
  return {
    target: path.win32.join(env['SystemRoot'] ?? 'C:\\Windows', 'explorer.exe'),
    args: url,
    own: false,
  };
}

/** A value inside single quotes in PowerShell, where the only special character is the quote itself. */
function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The PowerShell that writes the shortcut. Windows has no command for it;
 * the shell's own object is the documented way. The script holds no double
 * quote, so it passes through a command line unchanged.
 */
export function shortcutScript(shortcut: {
  file: string;
  target: string;
  args: string;
  hotkey: string;
}): string {
  return [
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut(${quote(shortcut.file)})`,
    `$s.TargetPath = ${quote(shortcut.target)}`,
    `$s.Arguments = ${quote(shortcut.args)}`,
    `$s.Hotkey = ${quote(shortcut.hotkey)}`,
    `$s.Description = 'repo-pulse: what needs you across your repositories'`,
    '$s.Save()',
  ].join('; ');
}

/** Creates the Start Menu shortcut that opens the dashboard, with its hotkey. */
export async function createShortcut(io: Io, url: string, hotkey: string): Promise<Outcome> {
  const file = shortcutFile(io.environment.env);
  if (file === null) {
    return { ok: false, lines: ['No Start Menu shortcut was made: APPDATA is not set.'] };
  }
  const { target, args, own } = appWindow(io, url);
  const powershell = path.win32.join(
    io.environment.env['SystemRoot'] ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const made = await io.run(powershell, [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    shortcutScript({ file, target, args, hotkey }),
  ]);
  if (made.code !== 0) {
    return { ok: false, lines: [`No Start Menu shortcut was made: ${saidBy(made)}`] };
  }
  return {
    ok: true,
    lines: [
      `${hotkeyWords(hotkey)} now opens the dashboard${own ? ' in a window of its own' : ''} (Start Menu shortcut "repo-pulse").`,
    ],
  };
}

/** Removes the Start Menu shortcut, if there is one. */
export function removeShortcut(io: Io): string[] {
  const file = shortcutFile(io.environment.env);
  if (file === null || !io.files.exists(file)) return [];
  io.files.remove(file);
  return ['Removed the Start Menu shortcut "repo-pulse".'];
}
