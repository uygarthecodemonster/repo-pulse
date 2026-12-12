import type { NeedKind, Urgency } from '@repo-pulse/shared';
import { cn } from '../lib/cn';
import { Icon, NEED_ICON } from './icons';

/** The word for each level of urgency. */
export const URGENCY_WORD: Record<Urgency, string> = {
  now: 'Now',
  soon: 'Soon',
  later: 'Can wait',
};

const FILL: Record<Urgency, string> = {
  now: 'bg-fail text-surface',
  soon: 'bg-warn text-surface',
  later: 'text-muted shadow-[inset_0_0_0_1.5px_var(--border)]',
};

const SIZE = {
  sm: { box: 'size-5', icon: 12 },
  md: { box: 'size-7', icon: 15 },
  lg: { box: 'size-9', icon: 18 },
} as const;

export interface DiscProps {
  urgency: Urgency;
  kind: NeedKind;
  size?: keyof typeof SIZE;
}

/**
 * The mark of something that needs the user. Its fill says how urgent it
 * is, and its icon says what kind of thing it is.
 */
export function Disc({ urgency, kind, size = 'md' }: DiscProps) {
  return (
    <span
      className={cn(
        'grid flex-none place-items-center rounded-full',
        SIZE[size].box,
        FILL[urgency],
      )}
      title={URGENCY_WORD[urgency]}
    >
      <Icon icon={NEED_ICON[kind]} size={SIZE[size].icon} />
    </span>
  );
}
