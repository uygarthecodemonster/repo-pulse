import path from 'node:path';
import type { ConfigEnvironment } from '../../config/paths.js';
import type { Io, Programs } from '../io.js';
import { saidBy, type Autostart, type Outcome } from './autostart.js';

/** The name systemd knows the service by. */
export const UNIT = 'repo-pulse.service';

/** Where the service's description lives: the user's own systemd folder, which needs no admin rights. */
export function unitFile({ env, homeDir }: Pick<ConfigEnvironment, 'env' | 'homeDir'>): string {
  const set = env['XDG_CONFIG_HOME'];
  // An empty value counts as not set, as the XDG specification says.
  const config = set === undefined || set === '' ? path.posix.join(homeDir, '.config') : set;
  return path.posix.join(config, 'systemd', 'user', UNIT);
}

/** A value in a unit file: in double quotes, with what systemd would expand written out. */
function quote(value: string): string {
  return `"${value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('%', '%%')
    .replaceAll('$', '$$$$')}"`;
}

/**
 * The service as systemd reads it: started with the user's session, and
 * started again when it ends with an error. The PATH from the moment of
 * installing is written in, which is how `gh` is found. No token is ever
 * written here: it is asked from `gh` when the server starts.
 */
export function unit(programs: Programs, searchPath: string | undefined): string {
  return [
    '[Unit]',
    'Description=repo-pulse, the local dashboard for your repositories',
    'After=network-online.target',
    '',
    '[Service]',
    `ExecStart=${quote(programs.node)} ${quote(programs.repoPulse)} start`,
    'Restart=on-failure',
    'RestartSec=10',
    ...(searchPath === undefined || searchPath === ''
      ? []
      : [`Environment=${quote(`PATH=${searchPath}`)}`]),
    '',
    '[Install]',
    'WantedBy=default.target',
    '',
  ].join('\n');
}

async function install(io: Io, startNow: boolean): Promise<Outcome> {
  const file = unitFile(io.environment);
  io.files.write(file, unit(io.programs, io.environment.env['PATH']));

  const reloaded = await io.run('systemctl', ['--user', 'daemon-reload']);
  const enabled =
    reloaded.code === 0
      ? await io.run('systemctl', ['--user', 'enable', ...(startNow ? ['--now'] : []), UNIT])
      : reloaded;
  if (enabled.code !== 0) {
    io.files.remove(file);
    return { ok: false, lines: [`systemd did not take the service: ${saidBy(enabled)}`] };
  }
  return {
    ok: true,
    lines: [
      `repo-pulse now starts when you log in (systemd user service "${UNIT}").`,
      ...(startNow ? ['Started it.'] : []),
    ],
  };
}

async function uninstall(io: Io): Promise<Outcome> {
  const file = unitFile(io.environment);
  if (!io.files.exists(file)) {
    return { ok: true, lines: ['repo-pulse was not set to start when you log in.'] };
  }
  // Stops it if it runs. That it does not run is fine.
  await io.run('systemctl', ['--user', 'disable', '--now', UNIT]);
  io.files.remove(file);
  await io.run('systemctl', ['--user', 'daemon-reload']);
  return {
    ok: true,
    lines: [`repo-pulse no longer starts when you log in (removed the service "${UNIT}").`],
  };
}

export const linux: Autostart = { name: 'systemd', install, uninstall };
