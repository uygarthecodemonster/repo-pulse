import http from 'node:http';
import {
  COPPICER_AGENT_NAME,
  COPPICER_DEPTH_MAX,
  COPPICER_ID,
  COPPICER_PROJECT,
  type AgentEvent,
  type AgentMark,
} from '@repo-pulse/shared';

/**
 * The notifications that mean an agent stopped in the middle of its work
 * to ask the user something. The one that only says a finished session is
 * idle is left out: that session is done, not blocked.
 */
const ASKING = new Set([
  'permission_prompt',
  'elicitation_dialog',
  'elicitation_url_dialog',
  'agent_needs_input',
]);

const SESSION = /^[\w.-]{1,100}$/;

/** The environment of the session the hook runs in, which it inherits. */
export type HookEnv = Readonly<Partial<Record<string, string>>>;

/** A value of the environment when it is as `pattern` says, else null. */
function given(env: HookEnv, name: string, pattern: RegExp): string | null {
  const value = env[name];
  return value !== undefined && pattern.test(value) ? value : null;
}

/**
 * Coppicer's marks on a session (contract §4.1), from its environment.
 * Only a mission id together with a contract version says a session is
 * Coppicer's: Coppicer also sets `COPPICER_AGENT_PORT`, which marks
 * nothing, so the prefix alone means nothing. The old `CONDUCTOR_` names
 * are not read: an unrelated program sets `CONDUCTOR_PORT` in its own
 * workspaces, and that prefix is its now. Undefined when the session is not
 * marked; null when the contract version is not a number. Each mark that is
 * not as the contract says is null, so nothing else from the environment
 * can travel with it.
 */
export function markOf(env: HookEnv): AgentMark | null | undefined {
  const contract = env['COPPICER_CONTRACT'];
  const mission = env['COPPICER_MISSION_ID'];
  if (contract === undefined || contract === '' || mission === undefined || mission === '') {
    return undefined;
  }
  if (!/^\d{1,6}$/.test(contract)) return null;
  const depth = Number(given(env, 'COPPICER_DEPTH', /^\d{1,2}$/) ?? Number.NaN);
  return {
    contract: Number(contract),
    mission: given(env, 'COPPICER_MISSION_ID', COPPICER_ID),
    agent: given(env, 'COPPICER_AGENT_ID', COPPICER_ID),
    // Empty for the lead, which has no parent.
    parent: given(env, 'COPPICER_PARENT_ID', COPPICER_ID),
    depth: depth >= 1 && depth <= COPPICER_DEPTH_MAX ? depth : null,
    name: given(env, 'COPPICER_AGENT_NAME', COPPICER_AGENT_NAME),
    project: given(env, 'COPPICER_PROJECT', COPPICER_PROJECT),
  };
}

/**
 * Turns what Claude Code hands a hook into the event repo-pulse is told,
 * or null when there is nothing to tell. Only the kind of event, the
 * session's id and its folder go on, with Coppicer's marks when the
 * session's environment has them: the prompt, the command, the tool's
 * output and the notification's text all stay here.
 */
export function eventOf(input: unknown, env: HookEnv = {}): AgentEvent | null {
  if (typeof input !== 'object' || input === null) return null;
  const hook = input as Record<string, unknown>;
  const session = hook['session_id'];
  if (typeof session !== 'string' || !SESSION.test(session)) return null;
  const cwd =
    typeof hook['cwd'] === 'string' && hook['cwd'] !== '' ? hook['cwd'].slice(0, 1000) : null;
  const event = kindOf(hook);
  if (event === null) return null;
  // Every event carries the marks: the server keeps the latest, and an event without them is any other session's.
  const coppicer = markOf(env);
  return coppicer === undefined ? { event, session, cwd } : { event, session, cwd, coppicer };
}

function kindOf(hook: Record<string, unknown>): AgentEvent['event'] | null {
  switch (hook['hook_event_name']) {
    case 'SessionStart':
      return 'started';
    case 'Stop':
      return 'stopped';
    case 'PostToolUse':
      return 'active';
    case 'Notification': {
      const type = hook['notification_type'];
      if (typeof type === 'string') return ASKING.has(type) ? 'waiting' : null;
      // Versions of Claude Code that do not name the kind: the text says whether it asks for a permission.
      return typeof hook['message'] === 'string' && /permission|approval/i.test(hook['message'])
        ? 'waiting'
        : null;
    }
    default:
      return null;
  }
}

/** Sends one event to the local server. It resolves when it was sent or given up on, and never rejects. */
export function post(port: number, event: AgentEvent, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const body = JSON.stringify(event);
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/v1/agent-events',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
        timeout: timeoutMs,
      },
      (response) => {
        response.resume();
        resolve(response.statusCode === 204);
      },
    );
    request.on('timeout', () => request.destroy());
    // Nothing is listening, or it did not answer in time: repo-pulse is not running, which is fine.
    request.on('error', () => {
      resolve(false);
    });
    request.end(body);
  });
}

export interface HookIo {
  /** What Claude Code wrote to the hook, or null when nothing came in time. */
  input: () => Promise<string | null>;
  port: number;
  /** How long the server gets to answer. */
  timeoutMs?: number;
  send?: typeof post;
  /** The session's environment, where Coppicer leaves its marks. */
  env?: HookEnv;
}

/**
 * What the hook does: read what Claude Code says, tell repo-pulse, done.
 * Nothing here can throw and nothing is printed, so the session it runs in
 * never notices it.
 */
export async function runHook({
  input,
  port,
  timeoutMs = 300,
  send = post,
  env = process.env,
}: HookIo): Promise<boolean> {
  try {
    const text = await input();
    if (text === null) return false;
    const event = eventOf(JSON.parse(text), env);
    return event === null ? false : await send(port, event, timeoutMs);
  } catch {
    return false;
  }
}

/** Reads a stream to its end, or gives up after a while and answers null. */
export function readAll(stream: NodeJS.ReadableStream, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      resolve(null);
    }, timeoutMs);
    stream.on('data', (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
    stream.on('end', () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    stream.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

/** The port a hook reports to: the one in its arguments, as written when the hooks were installed. */
export function portOf(argv: readonly string[], fallback: number): number {
  const port = Number(argv.find((arg) => /^\d+$/.test(arg)));
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : fallback;
}
