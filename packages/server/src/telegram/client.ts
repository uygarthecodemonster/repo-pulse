import type { TelegramCredentials } from './credentials.js';

/** The longest text Telegram takes in one message. */
export const MAX_MESSAGE = 4096;

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Why a message was not sent. It never holds the token, the chat or the text. */
export class TelegramError extends Error {
  constructor(
    message: string,
    /** True when sending again later cannot help: the token or the chat is wrong. */
    readonly rejected: boolean,
  ) {
    super(message);
    this.name = 'TelegramError';
  }
}

/** A text cut to what one message holds, at a line where there is one. */
export function fit(text: string, most = MAX_MESSAGE): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most - 2);
  const line = cut.lastIndexOf('\n');
  return `${line > most / 2 ? cut.slice(0, line) : cut}\n…`;
}

/**
 * Sends one message as the bot. This is the only call repo-pulse ever
 * makes to Telegram: it never asks for updates and never sets a webhook,
 * so nothing anybody writes to the bot is ever read.
 *
 * The address holds the token, so nothing from a failed request is passed
 * on: only what kind of failure it was.
 */
export async function sendMessage(
  { token, chat }: TelegramCredentials,
  text: string,
  fetcher: Fetch = fetch,
): Promise<void> {
  let response: Response;
  try {
    response = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text: fit(text),
        // Plain text: no markup to escape, and no preview fetched for a link.
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new TelegramError('Telegram could not be reached.', false);
  }
  if (response.ok) return;
  const { status } = response;
  if (status === 401 || status === 404) {
    throw new TelegramError('Telegram did not accept the bot token.', true);
  }
  if (status === 400 || status === 403) {
    throw new TelegramError('Telegram did not accept the chat: the bot cannot write to it.', true);
  }
  throw new TelegramError(`Telegram answered with an error (${String(status)}).`, false);
}
