import type { Overview } from '@repo-pulse/shared';
import { X } from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from '../ui/button';
import { Kbd } from '../ui/kbd';
import { sentence } from './logic';

const TODAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

const TONE = {
  now: 'text-fail-fg',
  soon: 'text-warn-fg',
  clear: 'text-ok-fg',
} as const;

export interface HeadlineProps {
  overview: Pick<Overview, 'needs' | 'moving' | 'done'>;
  /** The repository the page is filtered to, if any. */
  filter: string | null;
  onClear: () => void;
  now: Date;
}

/**
 * The state of everything in one sentence: the three counts, each in the
 * colour of its zone. Above it, the day, or the repository the page is
 * filtered to.
 */
export function Headline({ overview, filter, onClear, now }: HeadlineProps) {
  const { needs, moving, done } = sentence(overview);
  return (
    <>
      <p className="flex min-h-7 items-center gap-2 text-sm text-muted">
        {filter === null ? (
          TODAY.format(now)
        ) : (
          <>
            <span className="truncate font-semibold text-fg">
              <span className="mono">{filter}</span>
            </span>
            <Button variant="quiet" icon={X} onClick={onClear}>
              Show everything
            </Button>
            <span className="max-sm:hidden">
              <Kbd>Esc</Kbd>
            </span>
          </>
        )}
      </p>
      <h1 className="text-2xl font-medium tracking-[-0.015em] text-balance max-sm:text-lg">
        <strong className={cn('font-bold', TONE[needs.tone])}>{needs.text}</strong>
        {moving !== null && <span className="text-run-fg"> {moving}</span>}
        {done !== null && <span className="text-ok-fg"> {done}</span>}
      </h1>
    </>
  );
}
