import { describe, expect, it } from 'vitest';
import { fit, MAX_MESSAGE, sendMessage, TelegramError, type Fetch } from './client.js';

const CREDENTIALS = { token: '123456:not-a-real-token', chat: '-1004242' };

function fakeTelegram(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: Fetch = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(answer());
  };
  return { fetcher, calls };
}
const sentBody = (init: RequestInit | undefined): unknown =>
  typeof init?.body === 'string' ? JSON.parse(init.body) : null;
const failure = async (answer: () => Response | Promise<Response>): Promise<TelegramError> => {
  try {
    await sendMessage(CREDENTIALS, 'hello', fakeTelegram(answer).fetcher);
  } catch (error) {
    if (error instanceof TelegramError) return error;
  }
  throw new Error('expected a TelegramError');
};

describe('sendMessage', () => {
  it('posts one plain message to the chat, as the bot', async () => {
    const { fetcher, calls } = fakeTelegram(() => new Response('{"ok":true}'));
    await sendMessage(CREDENTIALS, 'Good morning.\nNothing needs you.', fetcher);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://api.telegram.org/bot123456:not-a-real-token/sendMessage');
    expect(calls[0]?.init.method).toBe('POST');
    expect(sentBody(calls[0]?.init)).toEqual({
      chat_id: '-1004242',
      text: 'Good morning.\nNothing needs you.',
      link_preview_options: { is_disabled: true },
    });
  });

  it('says what kind of failure it was, and never the token, the chat or the text', async () => {
    const cases: [number, string, boolean][] = [
      [401, 'Telegram did not accept the bot token.', true],
      [404, 'Telegram did not accept the bot token.', true],
      [400, 'Telegram did not accept the chat: the bot cannot write to it.', true],
      [403, 'Telegram did not accept the chat: the bot cannot write to it.', true],
      [429, 'Telegram answered with an error (429).', false],
      [502, 'Telegram answered with an error (502).', false],
    ];
    for (const [status, message, rejected] of cases) {
      const error = await failure(
        () => new Response(`{"description":"token ${CREDENTIALS.token}"}`, { status }),
      );
      expect([error.message, error.rejected]).toEqual([message, rejected]);
    }
  });

  it('says only that Telegram could not be reached when the request itself fails', async () => {
    const error = await failure(() =>
      Promise.reject(
        new Error(
          `connect failed for https://api.telegram.org/bot${CREDENTIALS.token}/sendMessage`,
        ),
      ),
    );
    expect(error.message).toBe('Telegram could not be reached.');
    expect(error.rejected).toBe(false);
    expect(JSON.stringify(error)).not.toContain('not-a-real-token');
    expect(String(error.stack)).not.toContain('not-a-real-token');
  });

  it('cuts a text that is too long for one message', async () => {
    const { fetcher, calls } = fakeTelegram(() => new Response('{"ok":true}'));
    await sendMessage(CREDENTIALS, 'x'.repeat(MAX_MESSAGE + 500), fetcher);
    const sent = (sentBody(calls[0]?.init) as { text: string }).text;
    expect(sent.length).toBeLessThanOrEqual(MAX_MESSAGE);
    expect(sent.endsWith('\n…')).toBe(true);
  });
});

describe('fit', () => {
  it('leaves a short text alone, and cuts a long one at a line', () => {
    expect(fit('short')).toBe('short');
    const lines = Array.from({ length: 30 }, (_, index) => `line ${String(index)}`).join('\n');
    const cut = fit(lines, 100);
    expect(cut.length).toBeLessThanOrEqual(100);
    expect(cut.endsWith('\n…')).toBe(true);
    // Every line that is left is whole.
    expect(
      cut
        .split('\n')
        .slice(0, -1)
        .every((line) => /^line \d+$/.test(line)),
    ).toBe(true);
    // A text without lines is cut where it has to be.
    expect(fit('y'.repeat(300), 100)).toBe(`${'y'.repeat(98)}\n…`);
  });
});
