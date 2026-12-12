import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import type { AgentEvent } from '@repo-pulse/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { eventOf, portOf, post, readAll, runHook } from './hook.js';

const SESSION = '11111111-2222-4333-8444-555555555555';
/** What Claude Code hands every hook, with texts that must not travel. */
const common = {
  session_id: SESSION,
  transcript_path: '/home/sam/.claude/projects/-work-harbor-web/x.jsonl',
  cwd: '/work/harbor-web',
  permission_mode: 'default',
};

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

/** A local server that records what it is sent and answers as told. */
async function listen(answer: (response: http.ServerResponse) => void) {
  const received: { path: string | undefined; body: string }[] = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      received.push({ path: request.url, body });
      answer(response);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as AddressInfo).port, received };
}

describe('eventOf', () => {
  it('names what happened, and carries nothing but the session and its folder', () => {
    const cases: [Record<string, unknown>, AgentEvent['event'] | null][] = [
      [
        { hook_event_name: 'SessionStart', source: 'startup', session_title: 'SECRET TITLE' },
        'started',
      ],
      [{ hook_event_name: 'Stop', last_assistant_message: 'SECRET ANSWER' }, 'stopped'],
      [
        {
          hook_event_name: 'PostToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'SECRET COMMAND' },
          tool_response: { stdout: 'SECRET OUTPUT' },
        },
        'active',
      ],
      [
        {
          hook_event_name: 'Notification',
          notification_type: 'permission_prompt',
          message: 'SECRET',
        },
        'waiting',
      ],
      [{ hook_event_name: 'Notification', notification_type: 'elicitation_dialog' }, 'waiting'],
      [{ hook_event_name: 'Notification', notification_type: 'agent_needs_input' }, 'waiting'],
      // A finished session that sits idle is done, not blocked.
      [{ hook_event_name: 'Notification', notification_type: 'idle_prompt' }, null],
      [{ hook_event_name: 'Notification', notification_type: 'auth_success' }, null],
      // Versions that do not name the kind.
      [
        { hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash' },
        'waiting',
      ],
      [{ hook_event_name: 'Notification', message: 'Claude is waiting for your input' }, null],
      [{ hook_event_name: 'Notification' }, null],
      [{ hook_event_name: 'PreCompact' }, null],
      [{}, null],
    ];
    for (const [hook, event] of cases) {
      const result = eventOf({ ...common, ...hook });
      expect(result, JSON.stringify(hook)).toEqual(
        event === null ? null : { event, session: SESSION, cwd: '/work/harbor-web' },
      );
      expect(JSON.stringify(result)).not.toContain('SECRET');
    }
  });

  it('tells nothing when it cannot say which session', () => {
    for (const input of [
      null,
      'text',
      7,
      { hook_event_name: 'Stop' },
      { hook_event_name: 'Stop', session_id: 12 },
      { hook_event_name: 'Stop', session_id: 'has spaces and "quotes"' },
      { hook_event_name: 'Stop', session_id: 'x'.repeat(101) },
    ]) {
      expect(eventOf(input)).toBeNull();
    }
    expect(eventOf({ hook_event_name: 'Stop', session_id: 'one' })).toEqual({
      event: 'stopped',
      session: 'one',
      cwd: null,
    });
    expect(
      eventOf({ hook_event_name: 'Stop', session_id: 'one', cwd: 'x'.repeat(2000) })?.cwd,
    ).toHaveLength(1000);
  });
});

describe('runHook', () => {
  const stop = JSON.stringify({
    ...common,
    hook_event_name: 'Stop',
    last_assistant_message: 'SECRET ANSWER',
  });

  it('sends the event to the local server', async () => {
    const server = await listen((response) => response.writeHead(204).end());
    expect(await runHook({ input: () => Promise.resolve(stop), port: server.port })).toBe(true);
    expect(server.received).toEqual([
      {
        path: '/api/v1/agent-events',
        body: JSON.stringify({ event: 'stopped', session: SESSION, cwd: '/work/harbor-web' }),
      },
    ]);
  });

  it('gives up quietly when repo-pulse is not running', async () => {
    const server = await listen((response) => response.writeHead(204).end());
    const { port } = server;
    servers.pop()?.close();
    const started = Date.now();
    expect(await runHook({ input: () => Promise.resolve(stop), port })).toBe(false);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('gives up quietly when the server does not answer in time, or refuses', async () => {
    const hanging = await listen(() => undefined);
    const started = Date.now();
    expect(
      await runHook({ input: () => Promise.resolve(stop), port: hanging.port, timeoutMs: 100 }),
    ).toBe(false);
    expect(Date.now() - started).toBeLessThan(600);

    const refusing = await listen((response) => response.writeHead(400).end());
    expect(await post(refusing.port, { event: 'stopped', session: 'one', cwd: null }, 300)).toBe(
      false,
    );
  });

  it('never throws, whatever it is handed', async () => {
    const send = () => Promise.reject(new Error('no network'));
    expect(await runHook({ input: () => Promise.resolve(stop), port: 1, send })).toBe(false);
    expect(await runHook({ input: () => Promise.resolve('not json'), port: 1 })).toBe(false);
    expect(await runHook({ input: () => Promise.resolve(null), port: 1 })).toBe(false);
    expect(await runHook({ input: () => Promise.reject(new Error('closed')), port: 1 })).toBe(
      false,
    );
    expect(
      await runHook({ input: () => Promise.resolve('{"hook_event_name":"PreCompact"}'), port: 1 }),
    ).toBe(false);
  });
});

describe('reading what Claude Code wrote', () => {
  it('reads to the end of the stream', async () => {
    const stream = new PassThrough();
    const text = readAll(stream, 1000);
    stream.write('{"a":');
    stream.end('1}');
    expect(await text).toBe('{"a":1}');
  });

  it('gives up on a stream that never ends, and on one that fails', async () => {
    expect(await readAll(new PassThrough(), 30)).toBeNull();
    const failing = new PassThrough();
    const text = readAll(failing, 1000);
    failing.destroy(new Error('broken pipe'));
    expect(await text).toBeNull();
  });
});

describe('portOf', () => {
  it('takes the port from the arguments, or else the usual one', () => {
    expect(portOf(['--repo-pulse', '5151'], 4242)).toBe(5151);
    expect(portOf(['--repo-pulse'], 4242)).toBe(4242);
    expect(portOf(['80'], 4242)).toBe(4242);
    expect(portOf(['99999'], 4242)).toBe(4242);
    expect(portOf([], 4242)).toBe(4242);
  });
});
