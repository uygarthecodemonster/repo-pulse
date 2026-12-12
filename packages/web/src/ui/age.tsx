import { cn } from '../lib/cn';
import { age, exact } from '../lib/time';
import { Tip } from './tooltip';

/** How long ago, short, with the exact time one hover away. */
export function Age({ at, now, className }: { at: string; now: Date; className?: string }) {
  return (
    <Tip text={exact(at)}>
      <time dateTime={at} className={cn('flex-none text-xs text-muted', className)}>
        {age(at, now)}
      </time>
    </Tip>
  );
}
