import path from 'node:path';
import { dataDir } from '../../db/open.js';
import type { Io, Programs } from '../io.js';
import { saidBy, xml, type Autostart, type Outcome } from './autostart.js';

/** The name of the task in Task Scheduler. */
export const TASK = 'repo-pulse';

/** A value inside single quotes in PowerShell, where the only special character is the quote itself. */
function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The task as Task Scheduler reads it. It runs as the user who installed it,
 * with that user's ordinary rights, when that user logs in, which is why
 * registering it needs no admin rights.
 *
 * A console program started by Task Scheduler gets a console window. To keep
 * that window away, the task starts PowerShell hidden, and PowerShell starts
 * the server and waits for it, so that ending the task ends the server.
 */
export function taskXml(user: string, programs: Programs, systemRoot: string): string {
  const powershell = path.win32.join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const command = `& ${quote(programs.node)} ${quote(programs.repoPulse)} start`;
  const args = `-NoProfile -NonInteractive -WindowStyle Hidden -Command "${command}"`;
  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '  <RegistrationInfo>',
    '    <Description>Starts repo-pulse, the local dashboard for your repositories, when you log in. Remove it with: repo-pulse uninstall</Description>',
    '  </RegistrationInfo>',
    '  <Triggers>',
    '    <LogonTrigger>',
    '      <Enabled>true</Enabled>',
    `      <UserId>${xml(user)}</UserId>`,
    '    </LogonTrigger>',
    '  </Triggers>',
    '  <Principals>',
    '    <Principal id="Author">',
    `      <UserId>${xml(user)}</UserId>`,
    '      <LogonType>InteractiveToken</LogonType>',
    '      <RunLevel>LeastPrivilege</RunLevel>',
    '    </Principal>',
    '  </Principals>',
    '  <Settings>',
    '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>',
    // A laptop on battery is still a machine someone works on.
    '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '    <StartWhenAvailable>true</StartWhenAvailable>',
    // It runs until logout: no time limit.
    '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>',
    '    <RestartOnFailure>',
    '      <Interval>PT1M</Interval>',
    '      <Count>5</Count>',
    '    </RestartOnFailure>',
    '    <Enabled>true</Enabled>',
    '  </Settings>',
    '  <Actions Context="Author">',
    '    <Exec>',
    `      <Command>${xml(powershell)}</Command>`,
    `      <Arguments>${xml(args)}</Arguments>`,
    '    </Exec>',
    '  </Actions>',
    '</Task>',
    '',
  ].join('\r\n');
}

/** The file as Task Scheduler wants it: UTF-16, little-endian, with its mark at the start. */
function utf16(text: string): Uint8Array {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

async function install(io: Io, startNow: boolean): Promise<Outcome> {
  const { env } = io.environment;
  const domain = env['USERDOMAIN'];
  const name = env['USERNAME'];
  if (!domain || !name) {
    return {
      ok: false,
      lines: ['Could not tell which Windows account this is: USERDOMAIN and USERNAME are not set.'],
    };
  }

  // Task Scheduler reads the task from a file. It is written, read once and removed.
  const file = path.win32.join(dataDir(io.environment), 'autostart-task.xml');
  io.files.write(
    file,
    utf16(taskXml(`${domain}\\${name}`, io.programs, env['SystemRoot'] ?? 'C:\\Windows')),
  );
  let created;
  try {
    created = await io.run('schtasks.exe', ['/Create', '/TN', TASK, '/XML', file, '/F']);
  } finally {
    io.files.remove(file);
  }
  if (created.code !== 0) {
    return { ok: false, lines: [`Task Scheduler did not take the task: ${saidBy(created)}`] };
  }

  const lines = [`repo-pulse now starts when you log in (Task Scheduler, task "${TASK}").`];
  if (startNow) {
    const started = await io.run('schtasks.exe', ['/Run', '/TN', TASK]);
    lines.push(
      started.code === 0
        ? 'Started it.'
        : `It could not be started just now (${saidBy(started)}). It will start at your next login, or start it with: repo-pulse start`,
    );
  }
  return { ok: true, lines };
}

async function uninstall(io: Io): Promise<Outcome> {
  const found = await io.run('schtasks.exe', ['/Query', '/TN', TASK]);
  if (found.code !== 0) {
    return { ok: true, lines: ['repo-pulse was not set to start when you log in.'] };
  }
  // Ending a task that is not running is an error to Task Scheduler and nothing to us.
  await io.run('schtasks.exe', ['/End', '/TN', TASK]);
  const removed = await io.run('schtasks.exe', ['/Delete', '/TN', TASK, '/F']);
  if (removed.code !== 0) {
    return { ok: false, lines: [`Task Scheduler did not remove the task: ${saidBy(removed)}`] };
  }
  return {
    ok: true,
    lines: [`repo-pulse no longer starts when you log in (removed the task "${TASK}").`],
  };
}

export const windows: Autostart = { name: 'Task Scheduler', install, uninstall };
