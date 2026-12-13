import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeIo, type FakeIo } from './cli.test-support.js';
import { runCli, USAGE } from './main.js';

const TOKEN = '123456:not-a-real-token';
const CHAT = '987654321';

const made: FakeIo[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((io) => io.remove()));
});

interface Sent {
  url: string;
  body: { chat_id: string; text: string };
}

/** A machine whose only network is a Telegram that answers as it is told. */
function machine({
  env = { REPO_PULSE_TELEGRAM_TOKEN: TOKEN, REPO_PULSE_TELEGRAM_CHAT: CHAT },
  config,
  answer = () => new Response('{"ok":true}'),
  ...options
}: Parameters<typeof fakeIo>[0] & { config?: string; answer?: () => Response } = {}) {
  const io = fakeIo({ env, ...options });
  made.push(io);
  if (config !== undefined) io.written.set(path.join(io.dir, 'config.toml'), config);
  const sent: Sent[] = [];
  io.fetch = (input, init) => {
    sent.push({
      url: typeof input === 'string' ? input : '',
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Sent['body'],
    });
    return Promise.resolve(answer());
  };
  return { io, sent };
}
const printed = (io: FakeIo) => [...io.lines, ...io.errors].join('\n');

describe('repo-pulse telegram test', () => {
  it('sends one line to the chat and says so, without printing the token or the chat', async () => {
    const { io, sent } = machine({
      config: '[telegram]\nenabled = true\nweekly_review = true\nalert_agents = true',
    });
    expect(await runCli(['telegram', 'test'], io)).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(sent[0]?.body.chat_id).toBe(CHAT);
    expect(sent[0]?.body.text.split('\n')).toEqual([
      'repo-pulse can write to this chat.',
      'You will get a digest every morning at 08:00, the weekly review on Sunday at 18:00, alerts.',
      'This bot only sends: it reads nothing that is written to it.',
    ]);
    expect(io.lines).toEqual(['Sent. Look at the chat: there is a message from your bot.']);
    expect(printed(io)).not.toMatch(/not-a-real-token|987654321/);
  });

  it('works while Telegram is turned off, and says how to turn it on', async () => {
    const { io, sent } = machine();
    expect(await runCli(['telegram', 'test'], io)).toBe(0);
    expect(sent[0]?.body.text).toContain('Telegram is still turned off in the configuration');
    expect(io.lines[1]).toBe(
      `To get the digest, set enabled = true under [telegram] in ${path.join(io.dir, 'config.toml')}`,
    );
  });

  it('says so when everything that could be sent is turned off', async () => {
    const { io, sent } = machine({ config: '[telegram]\nenabled = true\ndigest = false' });
    expect(await runCli(['telegram', 'test'], io)).toBe(0);
    expect(sent[0]?.body.text).toContain('Nothing is turned on to be sent.');
  });

  it('reads the token and the chat from the credential store when the environment has none', async () => {
    const { io, sent } = machine({
      env: {},
      platform: process.platform === 'win32' ? 'win32' : process.platform,
      programs: {
        'telegram-token': { stdout: `${TOKEN}\n` },
        'telegram-chat': { stdout: CHAT },
      },
    });
    if (!['win32', 'darwin', 'linux'].includes(process.platform)) return;
    expect(await runCli(['telegram', 'test'], io)).toBe(0);
    expect(sent[0]?.url).toContain(TOKEN);
    expect(io.ran).toHaveLength(2);
    // What was run names where to look, and nothing that was found.
    expect(io.ran.join('\n')).not.toMatch(/not-a-real-token|987654321/);
  });

  it('says where to put them when they are nowhere', async () => {
    const { io, sent } = machine({ env: {}, programs: { telegram: { code: 1 } } });
    expect(await runCli(['telegram', 'test'], io)).toBe(1);
    expect(sent).toEqual([]);
    expect(io.errors).toEqual([
      'The bot token or the chat was not found.',
      'Set REPO_PULSE_TELEGRAM_TOKEN and REPO_PULSE_TELEGRAM_CHAT, or put both into the credential store of this system.',
      'How: docs/telegram.md',
    ]);
  });

  it('says what Telegram did not accept, and what to check', async () => {
    const { io } = machine({
      answer: () => new Response(`{"description":"bot ${TOKEN} unauthorized"}`, { status: 401 }),
    });
    expect(await runCli(['telegram', 'test'], io)).toBe(1);
    expect(io.errors).toEqual([
      'Telegram did not accept the bot token.',
      'Check the token and the number of the chat, and that you have written to the bot once.',
    ]);
    expect(printed(io)).not.toContain('not-a-real-token');
  });

  it('says only that Telegram was not reached when the network fails', async () => {
    const { io } = machine();
    io.fetch = () => Promise.reject(new Error(`no route to api.telegram.org/bot${TOKEN}`));
    expect(await runCli(['telegram', 'test'], io)).toBe(1);
    expect(io.errors).toEqual(['Telegram could not be reached.']);
  });

  it('stops at a configuration that has to be fixed first', async () => {
    const { io, sent } = machine({ config: '[telegram]\ntoken = "123456:made-up"' });
    expect(await runCli(['telegram', 'test'], io)).toBe(2);
    expect(sent).toEqual([]);
    expect(io.errors.join('\n')).toContain('telegram.token: unknown setting');
    expect(io.errors.join('\n')).not.toContain('made-up');
  });

  it('is the only thing to do with Telegram, and is in the help', async () => {
    const { io } = machine();
    expect(await runCli(['telegram'], io)).toBe(2);
    expect(await runCli(['telegram', 'listen'], io)).toBe(2);
    expect(io.errors).toEqual([
      'Say what: repo-pulse telegram test',
      'Say what: repo-pulse telegram test',
    ]);
    expect(USAGE).toContain('repo-pulse telegram test');
  });
});
