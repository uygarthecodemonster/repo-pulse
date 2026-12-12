import { isDeepStrictEqual } from 'node:util';
import { ConfigError, loadConfig } from '../config/load.js';
import { pathsFor } from '../config/paths.js';
import type { Io, Programs } from './io.js';

type Json = Record<string, unknown>;

/** The argument that marks a hook as repo-pulse's own, wherever repo-pulse is installed. */
export const HOOK_MARK = '--repo-pulse';

/** The events repo-pulse listens to, and which of them each hook is narrowed to. */
const EVENTS: readonly { event: string; matcher?: string }[] = [
  { event: 'SessionStart' },
  { event: 'Stop' },
  // The tools that run commands. Everything else an agent does is read from its transcript.
  { event: 'PostToolUse', matcher: 'Bash|PowerShell' },
  { event: 'Notification' },
];

function object(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : null;
}

/**
 * The hook as Claude Code's settings hold it. It is started without a
 * shell, so no path in it is ever interpreted. `async` lets the session go
 * on without waiting for it, and the timeout is the least Claude Code takes.
 */
export function hookHandler(programs: Programs, port: number): Json {
  return {
    type: 'command',
    command: programs.node,
    args: [programs.hook, HOOK_MARK, String(port)],
    async: true,
    timeout: 1,
  };
}

function isOurs(handler: unknown): boolean {
  const args = object(handler)?.['args'];
  return Array.isArray(args) && args.includes(HOOK_MARK);
}

/** A problem with the shape of the settings, said so that the user can find it. */
export class SettingsShapeError extends Error {}

/** The groups of hooks of each event, checked to be what Claude Code documents. */
function groupsOf(settings: Json): Map<string, Json[]> {
  const groups = new Map<string, Json[]>();
  const hooks = settings['hooks'];
  if (hooks === undefined) return groups;
  const events = object(hooks);
  if (events === null) throw new SettingsShapeError('"hooks" is not an object');
  for (const [event, list] of Object.entries(events)) {
    if (!Array.isArray(list) || list.some((group) => object(group) === null)) {
      throw new SettingsShapeError(`"hooks.${event}" is not a list of hook groups`);
    }
    groups.set(event, list as Json[]);
  }
  return groups;
}

/** Whether the settings hold a hook of repo-pulse. */
export function hasOurHooks(settings: Json): boolean {
  return [...groupsOf(settings).values()].some((groups) =>
    groups.some((group) => {
      const handlers = group['hooks'];
      return Array.isArray(handlers) && handlers.some(isOurs);
    }),
  );
}

/**
 * The settings without repo-pulse's hooks. Every other hook, group and
 * setting stays as it is and where it is. What becomes empty by taking
 * ours out goes too, so nothing of repo-pulse is left behind.
 */
export function withoutOurHooks(settings: Json): Json {
  const groups = groupsOf(settings);
  if (groups.size === 0) return settings;
  const events: Json = {};
  for (const [event, list] of groups) {
    const kept = list.flatMap((group) => {
      const handlers = group['hooks'];
      if (!Array.isArray(handlers) || !handlers.some(isOurs)) return [group];
      const others = handlers.filter((handler) => !isOurs(handler));
      return others.length === 0 ? [] : [{ ...group, hooks: others }];
    });
    if (kept.length > 0 || list.length === 0) events[event] = kept;
  }
  if (Object.keys(events).length > 0) return { ...settings, hooks: events };
  return Object.fromEntries(Object.entries(settings).filter(([key]) => key !== 'hooks'));
}

/** The settings with repo-pulse's hooks added after whatever is there. Hooks of an earlier install are replaced. */
export function withOurHooks(settings: Json, handler: Json): Json {
  const clean = withoutOurHooks(settings);
  const events: Json = { ...object(clean['hooks']) };
  for (const { event, matcher } of EVENTS) {
    const existing = Array.isArray(events[event]) ? (events[event] as unknown[]) : [];
    events[event] = [...existing, { ...(matcher !== undefined && { matcher }), hooks: [handler] }];
  }
  return { ...clean, hooks: events };
}

/** The file as text, in the indentation it had. */
function print(settings: Json, like: string | null): string {
  const indent = like === null ? null : /^([ \t]+)"/m.exec(like);
  return `${JSON.stringify(settings, null, indent?.[1] ?? 2)}\n`;
}

interface Target {
  file: string;
  backup: string;
  port: number;
}

function target(io: Io): Target {
  const { config } = loadConfig(io.environment);
  const file = pathsFor(io.environment.platform).join(config.claude.dir, 'settings.json');
  return { file, backup: `${file}.before-repo-pulse`, port: config.port };
}

/** Reads the settings file. `settings` is null when the file cannot be understood, and that was said. */
function read(io: Io, file: string): { text: string | null; settings: Json | null } {
  const text = io.environment.readFile(file);
  if (text === null) return { text, settings: {} };
  const settings = object(safeParse(text));
  if (settings === null) {
    io.err(`${file} is not a JSON object, so repo-pulse left it alone. Nothing was changed.`);
  }
  return { text, settings };
}

function refused(io: Io, error: unknown, file: string): number {
  if (error instanceof SettingsShapeError) {
    io.err(`In ${file}, ${error.message}, so repo-pulse left it alone. Nothing was changed.`);
    return 1;
  }
  if (error instanceof ConfigError) {
    io.err(error.message);
    return 2;
  }
  throw error;
}

/**
 * `repo-pulse claude install-hooks`: adds four hooks to Claude Code's own
 * settings, so that a session tells repo-pulse the moment it starts, runs
 * a command, waits for the user or stops.
 *
 * The file is copied first, and only repo-pulse's own entries are added:
 * no other hook or setting is touched.
 */
export function installHooks(io: Io): number {
  let where: Target | null = null;
  try {
    where = target(io);
    const { text, settings } = read(io, where.file);
    if (settings === null) return 1;
    const merged = withOurHooks(settings, hookHandler(io.programs, where.port));
    // The copy is of the file before repo-pulse first touched it, so a second install does not replace it.
    const copied = text !== null && !hasOurHooks(settings);
    if (copied) io.files.write(where.backup, text);
    io.files.write(where.file, print(merged, text));

    io.out(
      'Claude Code now tells repo-pulse when a session starts, runs a command, waits for you or stops.',
    );
    io.out(
      text === null
        ? `Created ${where.file}`
        : `Added four hooks to ${where.file}${copied ? `, and kept the file as it was at ${where.backup}` : ''}`,
    );
    io.out('Sessions that are open now pick this up when they are started again.');
    io.out('To undo this: repo-pulse claude uninstall-hooks');
    return 0;
  } catch (error) {
    return refused(io, error, where?.file ?? 'the settings of Claude Code');
  }
}

/**
 * `repo-pulse claude uninstall-hooks`: takes repo-pulse's hooks out again.
 * When nothing else changed in the meantime, the file is put back exactly
 * as it was, byte for byte; otherwise only repo-pulse's entries go and
 * whatever was changed since stays.
 */
export function uninstallHooks(io: Io): number {
  let where: Target | null = null;
  try {
    where = target(io);
    const { text, settings } = read(io, where.file);
    if (settings === null) return 1;
    if (text === null || !hasOurHooks(settings)) {
      io.out('No hooks of repo-pulse are installed in Claude Code.');
      return 0;
    }
    const rest = withoutOurHooks(settings);
    const before = io.environment.readFile(where.backup);
    if (before !== null && isDeepStrictEqual(rest, safeParse(before))) {
      io.files.write(where.file, before);
      io.out(`Removed repo-pulse's hooks. ${where.file} is exactly as it was before.`);
    } else if (before === null && Object.keys(rest).length === 0) {
      // repo-pulse made the file, and nothing else is in it.
      io.files.remove(where.file);
      io.out(`Removed repo-pulse's hooks, and ${where.file} with them: nothing else was in it.`);
    } else {
      io.files.write(where.file, print(rest, text));
      io.out(`Removed repo-pulse's hooks from ${where.file}. Everything else in it is untouched.`);
    }
    io.files.remove(where.backup);
    return 0;
  } catch (error) {
    return refused(io, error, where?.file ?? 'the settings of Claude Code');
  }
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}
