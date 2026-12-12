import type { Setting } from '@repo-pulse/shared';
import { useState } from 'react';
import { askPermission, NOTIFY, notifyingAbout, permission } from '../lib/notify';
import { Button } from '../ui/button';
import { Glyph, type GlyphKind } from '../ui/glyph';

/** "a, b and c". */
function listed(words: readonly string[]): string {
  return words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;
}

/**
 * Whether desktop notifications reach the user, which takes two things: the
 * configuration has to turn them on, and this browser has to be allowed to
 * show them. The second can only be given here, from a click.
 */
export function NotificationState({ settings }: { settings: readonly Setting[] }) {
  const [allowed, setAllowed] = useState(permission);
  const about = notifyingAbout(settings);

  const say = (glyph: GlyphKind, text: string, detail: string) => (
    <>
      <p className="flex items-center gap-2">
        <Glyph kind={glyph} />
        <span className="font-medium">{text}</span>
      </p>
      <p className="text-sm text-muted">{detail}</p>
    </>
  );

  if (about.length === 0) {
    return (
      <>
        <p className="flex items-center gap-2">
          <Glyph kind="none" />
          <span className="font-medium">Off</span>
        </p>
        <p className="text-sm text-muted">
          Turn them on with <span className="mono">notifications.desktop = true</span> in the
          configuration file.
        </p>
      </>
    );
  }
  if (allowed === 'unsupported') {
    return say('warn', 'This browser cannot show them', 'They are on in the configuration.');
  }
  if (allowed === 'denied') {
    return say(
      'warn',
      'Blocked in this browser',
      'Allow notifications for this address in the browser’s site settings, then reload the page.',
    );
  }
  if (allowed === 'default') {
    return (
      <>
        {say(
          'warn',
          'Not allowed in this browser yet',
          'They are on in the configuration. The browser asks once whether repo-pulse may show them.',
        )}
        <Button
          className="mt-2"
          onClick={() => {
            void askPermission().then(setAllowed);
          }}
        >
          Allow notifications
        </Button>
      </>
    );
  }
  return say(
    'ok',
    'On',
    `While repo-pulse is open in this browser: ${listed(about.map((key) => NOTIFY[key]?.words ?? key))}.`,
  );
}
