import { ConfigError, loadConfig } from '../config/load.js';
import type { Autostart } from './autostart/autostart.js';
import { linux } from './autostart/linux.js';
import { macos } from './autostart/macos.js';
import {
  createShortcut,
  DEFAULT_HOTKEY,
  parseHotkey,
  removeShortcut,
} from './autostart/shortcut.js';
import { windows } from './autostart/windows.js';
import type { Io } from './io.js';
import { localUrl, probe } from './probe.js';

/** This system's way of starting a program at login, or null where repo-pulse knows none. */
export function autostartFor(platform: NodeJS.Platform): Autostart | null {
  if (platform === 'win32') return windows;
  if (platform === 'darwin') return macos;
  if (platform === 'linux') return linux;
  return null;
}

const UNKNOWN_SYSTEM =
  'repo-pulse does not know how to start at login on this system. Start it yourself with: repo-pulse start';

export interface InstallOptions {
  /** The keys that open the dashboard, on Windows. By default Ctrl+Alt+P. */
  hotkey?: string | undefined;
  /** False to leave the Start Menu alone. */
  shortcut?: boolean;
}

/**
 * `repo-pulse install`: registers repo-pulse to start when the user logs in,
 * and starts it now unless it is running already. On Windows it also puts
 * a shortcut with a hotkey into the Start Menu. It changes nothing that
 * needs admin rights, and `repo-pulse uninstall` takes all of it back.
 */
export async function install(io: Io, options: InstallOptions = {}): Promise<number> {
  const hotkey = parseHotkey(options.hotkey ?? DEFAULT_HOTKEY);
  if (hotkey === null) {
    io.err(
      `"${options.hotkey ?? ''}" is not a hotkey repo-pulse can set. Use Ctrl or Alt with a letter, a digit or a function key, such as Ctrl+Alt+P.`,
    );
    return 2;
  }
  let config;
  try {
    ({ config } = loadConfig(io.environment));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const autostart = autostartFor(io.environment.platform);
  if (autostart === null) {
    io.err(UNKNOWN_SYSTEM);
    return 1;
  }

  // One that runs already, from a terminal, keeps running: the registration takes over at the next login.
  const running = await probe(io, config.port);
  const outcome = await autostart.install(io, running === null);
  for (const line of outcome.lines) (outcome.ok ? io.out : io.err)(line);
  if (!outcome.ok) return 1;

  if (running !== null) io.out('It is running already, so it was left as it is.');
  if (io.environment.platform === 'win32' && options.shortcut !== false) {
    // The start at login stands without the shortcut, so a shortcut that fails is said and not fatal.
    const shortcut = await createShortcut(io, localUrl(config.port), hotkey);
    for (const line of shortcut.lines) (shortcut.ok ? io.out : io.err)(line);
  }
  io.out(`The dashboard is at ${localUrl(config.port)}`);
  io.out('To undo this: repo-pulse uninstall');
  return 0;
}

/** `repo-pulse uninstall`: stops what was started at login and removes the registration. */
export async function uninstall(io: Io): Promise<number> {
  const autostart = autostartFor(io.environment.platform);
  if (autostart === null) {
    io.err(UNKNOWN_SYSTEM);
    return 1;
  }
  const outcome = await autostart.uninstall(io);
  for (const line of outcome.lines) (outcome.ok ? io.out : io.err)(line);
  if (io.environment.platform === 'win32') for (const line of removeShortcut(io)) io.out(line);
  return outcome.ok ? 0 : 1;
}
