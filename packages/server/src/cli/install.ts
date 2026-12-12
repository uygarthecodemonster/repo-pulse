import { ConfigError, loadConfig } from '../config/load.js';
import type { Autostart } from './autostart/autostart.js';
import { linux } from './autostart/linux.js';
import { macos } from './autostart/macos.js';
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

/**
 * `repo-pulse install`: registers repo-pulse to start when the user logs in,
 * and starts it now unless it is running already. It changes nothing that
 * needs admin rights, and `repo-pulse uninstall` takes all of it back.
 */
export async function install(io: Io): Promise<number> {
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
  return outcome.ok ? 0 : 1;
}
