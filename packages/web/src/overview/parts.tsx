import type { Action } from '@repo-pulse/shared';
import type { ReactNode } from 'react';
import { runAction } from '../lib/actions';
import { cn } from '../lib/cn';
import { age, exact } from '../lib/time';
import { buttonClass, type ButtonVariant } from '../ui/button';
import { ACTION_ICON, Icon } from '../ui/icons';
import { Tip } from '../ui/tooltip';

/** The three states of work. Each has a fixed place on the page and its own colour. */
export type Zone = 'needs' | 'moving' | 'done';

const GROUND: Record<Zone, string> = {
  needs: 'bg-zone-needs',
  moving: 'bg-zone-moving',
  done: 'bg-zone-done',
};

export interface LaneProps {
  zone: Zone;
  /** The id of the heading, which names the lane. */
  id: string;
  /** What stands at the head: the count, or a glyph when there is nothing to count. */
  head: ReactNode;
  title: string;
  /** What the count is made of. */
  summary: string;
  /** What sits at the far end of the head, such as the keys that work here. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A state zone: a tinted ground with no border, headed by its count. */
export function Lane({ zone, id, head, title, summary, aside, className, children }: LaneProps) {
  return (
    <section
      aria-labelledby={id}
      className={cn('rounded-xl p-4 max-sm:p-3', GROUND[zone], className)}
    >
      <header className="mb-3 flex items-center gap-3 px-1">
        {head}
        <div className="min-w-0">
          <h2 id={id} className="text-md font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted">{summary}</p>
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** The count at the head of a zone. Here the number is the state, so it may be large. */
export function LaneCount({ value, className }: { value: number; className: string }) {
  return (
    <span
      className={cn(
        'min-w-[1ch] text-count font-bold tracking-[-0.03em] max-sm:text-[36px] max-sm:leading-9',
        className,
      )}
    >
      {value}
    </span>
  );
}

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

export interface ActionButtonProps {
  action: Action;
  variant?: ButtonVariant;
  /** On a phone a row's button is its icon alone; the label stays for screen readers. */
  compact?: boolean;
}

/**
 * A verb and its object. A link is a real link, so it can be opened in a
 * new tab or copied; a command to copy is a button.
 */
export function ActionButton({ action, variant = 'default', compact = false }: ActionButtonProps) {
  const content = (
    <>
      <Icon
        icon={ACTION_ICON[action.method]}
        size={14}
        className={variant === 'primary' ? undefined : 'text-muted'}
      />
      <span className={compact ? 'max-sm:sr-only' : undefined}>{action.label}</span>
    </>
  );
  const className = buttonClass(variant, compact ? 'max-sm:size-8 max-sm:px-0' : undefined);

  if (action.method === 'copy') {
    return (
      <button
        type="button"
        className={className}
        onClick={() => {
          runAction(action);
        }}
      >
        {content}
      </button>
    );
  }
  return (
    <a
      className={className}
      href={action.target}
      {...(action.method === 'link' && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {content}
    </a>
  );
}
