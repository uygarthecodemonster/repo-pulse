import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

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
          {/* Focusable from code only: the keyboard lands here when what it was on leaves. */}
          <h2 id={id} tabIndex={-1} className="text-md font-semibold focus:outline-none">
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
