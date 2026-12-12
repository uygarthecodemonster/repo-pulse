import type { Io, RunResult } from '../io.js';

/** What registering or removing the start at login came to, in lines for the user. */
export interface Outcome {
  ok: boolean;
  lines: string[];
}

/** One system's way of starting repo-pulse when the user logs in. None of them needs admin rights. */
export interface Autostart {
  /** What the system calls it, such as "Task Scheduler". */
  name: string;
  /** Registers the start at login. With `startNow`, also starts it at once. */
  install: (io: Io, startNow: boolean) => Promise<Outcome>;
  /** Stops what was started at login and removes the registration. */
  uninstall: (io: Io) => Promise<Outcome>;
}

/** What a program said when it failed, in one line. */
export function saidBy(result: RunResult): string {
  const text = (result.stderr.trim() || result.stdout.trim()).split(/\r?\n/)[0] ?? '';
  return text === '' ? `it ended with code ${result.code}` : text;
}

/** Text as it may stand inside an XML document. */
export function xml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}
