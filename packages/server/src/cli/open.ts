import { ConfigError, loadConfig } from '../config/load.js';
import type { Io } from './io.js';
import { localUrl, probe } from './probe.js';

/**
 * Opens an address in the user's browser. The address is always one of
 * repo-pulse's own, and it is passed as one argument to a fixed program,
 * never through a shell.
 */
export function openUrl(io: Io, url: string): void {
  const { platform } = io.environment;
  if (platform === 'win32') {
    // `start` would need a shell, where `&` in an address means something else.
    io.launch('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
  } else if (platform === 'darwin') {
    io.launch('open', [url]);
  } else {
    io.launch('xdg-open', [url]);
  }
}

/** `repo-pulse open [path]`: opens the dashboard, or one of its views, in the browser. */
export async function open(io: Io, view = '/'): Promise<number> {
  let config;
  try {
    ({ config } = loadConfig(io.environment));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const running = await probe(io, config.port);
  if (running === null) {
    io.err(
      `repo-pulse is not running on ${localUrl(config.port)}. Start it with: repo-pulse start`,
    );
    return 1;
  }
  // Only a path inside the dashboard: whatever is typed stays on this machine's own address.
  const target = new URL(view.startsWith('/') ? view : `/${view}`, running.url);
  openUrl(io, new URL(`${target.pathname}${target.search}`, running.url).href);
  io.out(`Opened ${running.url}${target.pathname}`);
  return 0;
}
