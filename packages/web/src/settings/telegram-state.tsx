import type { TelegramStatus } from '@repo-pulse/shared';
import { useNow } from '../lib/now';
import { ageWords } from '../lib/time';
import { ActionButton } from '../ui/action-button';
import { Glyph } from '../ui/glyph';
import { TELEGRAM_TEST, TELEGRAM_WORDS } from './logic';

/**
 * How Telegram stands. The token and the chat are not shown and could not
 * be: the page is never given them. When something is wrong, the next step
 * is the command that says exactly what.
 */
export function TelegramState({ telegram }: { telegram: TelegramStatus }) {
  const now = useNow();
  const words = TELEGRAM_WORDS[telegram.state];
  return (
    <>
      <p className="flex items-center gap-2">
        <Glyph kind={words.glyph} />
        <span className="font-medium">{words.text}</span>
      </p>
      <p className="text-sm text-muted">{words.detail}</p>
      {telegram.lastSentAt !== null && (
        <p className="text-sm text-muted">
          The last message went out {ageWords(telegram.lastSentAt, now)}.
        </p>
      )}
      {words.tryIt && (
        <div className="mt-2">
          <ActionButton
            action={{ label: 'Copy test command', method: 'copy', target: TELEGRAM_TEST }}
          />
        </div>
      )}
    </>
  );
}
