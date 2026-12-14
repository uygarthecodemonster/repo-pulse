import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/**
 * The arguments for Node that make a program which ends at once, with exit
 * code 1 and printing nothing unless told otherwise, after it has written
 * its process id to `marker`, so that a test can tell when it has ended.
 * What it prints must be short: a pipe that nobody reads fills up. With
 * `holdOutputMs`, it leaves behind a program of its own that keeps its
 * output open that long, detached, or Windows would end it with it; its
 * process id goes to `marker` + `.holder`, for {@link stopHolder}.
 */
export function endingAtOnce(
  marker: string,
  { code = 1, prints = '', holdOutputMs = 0 } = {},
): string[] {
  const holder = `setTimeout(() => {}, ${holdOutputMs})`;
  return [
    '-e',
    [
      `process.stdout.write(${JSON.stringify(prints)});`,
      holdOutputMs > 0
        ? `const kept = require('node:child_process').spawn(process.execPath, ['-e', '${holder}'], { stdio: 'inherit', detached: true }); kept.unref(); require('node:fs').writeFileSync(${JSON.stringify(`${marker}.holder`)}, String(kept.pid));`
        : '',
      `require('node:fs').writeFileSync(${JSON.stringify(marker)}, String(process.pid));`,
      `process.exitCode = ${code};`,
    ].join(' '),
  ];
}

/**
 * Keeps this process busy, without letting its event loop run, until the
 * program started with {@link endingAtOnce} has ended. That is what a
 * loaded machine does: the time a program was given runs out before the
 * process gets round to seeing that the program ended, so both wait
 * together and the timer is handled first.
 */
export function busyUntilEnded(marker: string, limitMs = 20_000): void {
  const deadline = Date.now() + limitMs;
  let pid = 0;
  while (pid === 0 || !hasEnded(pid)) {
    if (Date.now() > deadline) throw new Error('The program did not end in time.');
    if (pid === 0 && existsSync(marker)) pid = Number(readFileSync(marker, 'utf8')) || 0;
  }
}

/**
 * Stops the program left behind by {@link endingAtOnce} with `holdOutputMs`,
 * so that no test leaves a process running after it.
 */
export function stopHolder(marker: string): void {
  try {
    const pid = Number(readFileSync(`${marker}.holder`, 'utf8'));
    // Never 0 or less: those would signal this process's whole group.
    if (pid > 0) process.kill(pid);
  } catch {
    // It was never started, or it has ended already.
  }
}

/** Whether a program has ended, before this process has seen it end. */
function hasEnded(pid: number): boolean {
  if (process.platform === 'win32') {
    // Windows says a program is not there once its exit code is set, while it may still be ending.
    // Only once the task list no longer has it can it no longer be stopped.
    return !answers(pid) && !listed(pid, 'tasklist', ['/FI', `PID eq ${pid}`, '/NH', '/FO', 'CSV']);
  }
  // Elsewhere an ended program stays listed until its parent sees it end: a zombie, state Z.
  return !listed(pid, 'ps', ['-o', 'stat=', '-p', String(pid)], (line) => !line.startsWith('Z'));
}

/** Whether a program answers the signal that only asks whether it is there. */
function answers(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Whether a program that lists processes lists this one, alive. It fails when there is none. */
function listed(
  pid: number,
  program: string,
  args: readonly string[],
  alive: (line: string) => boolean = (line) => line.includes(`"${pid}"`),
): boolean {
  try {
    const line = execFileSync(program, args, { encoding: 'utf8', windowsHide: true }).trim();
    return line !== '' && alive(line);
  } catch {
    return false;
  }
}
