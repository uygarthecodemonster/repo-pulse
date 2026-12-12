import path from 'node:path';
import type { Io, Programs } from '../io.js';
import { saidBy, xml, type Autostart, type Outcome } from './autostart.js';

/** The name launchd knows the agent by. */
export const LABEL = 'local.repo-pulse';

/** Where the agent's description lives: the user's own launch agents, which need no admin rights. */
export function plistFile(homeDir: string): string {
  return path.posix.join(homeDir, 'Library', 'LaunchAgents', `${LABEL}.plist`);
}

/**
 * The agent as launchd reads it: started at login, and started again when
 * it ends with an error. launchd gives a program almost no PATH, so the one
 * from the moment of installing is written in, which is how `gh` is found.
 * No token is ever written here: it is asked from `gh` when the server starts.
 */
export function plist(programs: Programs, searchPath: string | undefined): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key>',
    `  <string>${LABEL}</string>`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    `    <string>${xml(programs.node)}</string>`,
    `    <string>${xml(programs.repoPulse)}</string>`,
    '    <string>start</string>',
    '  </array>',
    '  <key>RunAtLoad</key>',
    '  <true/>',
    '  <key>KeepAlive</key>',
    '  <dict>',
    '    <key>SuccessfulExit</key>',
    '    <false/>',
    '  </dict>',
    '  <key>ProcessType</key>',
    '  <string>Background</string>',
    ...(searchPath === undefined || searchPath === ''
      ? []
      : [
          '  <key>EnvironmentVariables</key>',
          '  <dict>',
          '    <key>PATH</key>',
          `    <string>${xml(searchPath)}</string>`,
          '  </dict>',
        ]),
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

/** The user's own corner of launchd, such as `gui/501`. */
async function domain(io: Io): Promise<string | null> {
  const id = await io.run('id', ['-u']);
  const uid = id.stdout.trim();
  return id.code === 0 && /^\d+$/.test(uid) ? `gui/${uid}` : null;
}

async function install(io: Io, startNow: boolean): Promise<Outcome> {
  const target = await domain(io);
  if (target === null) return { ok: false, lines: ['Could not tell which user this is.'] };

  const file = plistFile(io.environment.homeDir);
  io.files.write(file, plist(io.programs, io.environment.env['PATH']));
  const lines = [`repo-pulse now starts when you log in (launchd, agent "${LABEL}").`];
  if (!startNow) return { ok: true, lines };

  // An agent of the same name from an earlier install has to go first. That there is none is fine.
  await io.run('launchctl', ['bootout', `${target}/${LABEL}`]);
  const loaded = await io.run('launchctl', ['bootstrap', target, file]);
  lines.push(
    loaded.code === 0
      ? 'Started it.'
      : `It could not be started just now (${saidBy(loaded)}). It will start at your next login, or start it with: repo-pulse start`,
  );
  return { ok: true, lines };
}

async function uninstall(io: Io): Promise<Outcome> {
  const file = plistFile(io.environment.homeDir);
  if (!io.files.exists(file)) {
    return { ok: true, lines: ['repo-pulse was not set to start when you log in.'] };
  }
  const target = await domain(io);
  // Stops it if it runs. That it does not run is fine.
  if (target !== null) await io.run('launchctl', ['bootout', `${target}/${LABEL}`]);
  io.files.remove(file);
  return {
    ok: true,
    lines: [`repo-pulse no longer starts when you log in (removed the agent "${LABEL}").`],
  };
}

export const macos: Autostart = { name: 'launchd', install, uninstall };
