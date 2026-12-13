import { ConfigError, loadConfig } from '../config/load.js';
import { sendMessage, TelegramError } from '../telegram/client.js';
import { CHAT_VARIABLE, readCredentials, TOKEN_VARIABLE } from '../telegram/credentials.js';
import type { Io } from './io.js';

/**
 * `repo-pulse telegram test`: sends one line to the chat, so that the user
 * knows today whether tomorrow's digest will arrive. It works whether or
 * not Telegram is turned on, and prints neither the token nor the chat.
 */
export async function telegramTest(io: Io): Promise<number> {
  let loaded;
  try {
    loaded = loadConfig(io.environment);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    io.err(error.message);
    return 2;
  }
  const { telegram } = loaded.config;

  const credentials = await readCredentials({
    env: io.environment.env,
    platform: io.environment.platform,
    run: async (program, args) => {
      const result = await io.run(program, args);
      return result.code === 0 ? result.stdout : null;
    },
  });
  if (credentials === null) {
    io.err('The bot token or the chat was not found.');
    io.err(
      `Set ${TOKEN_VARIABLE} and ${CHAT_VARIABLE}, or put both into the credential store of this system.`,
    );
    io.err('How: docs/telegram.md');
    return 1;
  }

  const plans = [
    telegram.digest && `a digest every morning at ${telegram.digestTime}`,
    telegram.weeklyReview && `the weekly review on Sunday at ${telegram.weeklyTime}`,
    (telegram.alertSecrets || telegram.alertFailingCi || telegram.alertAgents) && 'alerts',
  ].filter((plan) => typeof plan === 'string');
  const text = [
    'repo-pulse can write to this chat.',
    !telegram.enabled
      ? 'Telegram is still turned off in the configuration, so nothing else will be sent.'
      : plans.length === 0
        ? 'Nothing is turned on to be sent.'
        : `You will get ${plans.join(', ')}.`,
    'This bot only sends: it reads nothing that is written to it.',
  ].join('\n');

  try {
    await sendMessage(credentials, text, (url, init) => io.fetch(url, init));
  } catch (error) {
    if (!(error instanceof TelegramError)) throw error;
    io.err(error.message);
    if (error.rejected) {
      io.err(
        'Check the token and the number of the chat, and that you have written to the bot once.',
      );
    }
    return 1;
  }
  io.out('Sent. Look at the chat: there is a message from your bot.');
  if (!telegram.enabled) {
    io.out(`To get the digest, set enabled = true under [telegram] in ${loaded.file.path}`);
  }
  return 0;
}
