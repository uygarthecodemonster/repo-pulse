import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { cn } from '../lib/cn';

/** The same numbers as the chart, as rows. The first column names the row. */
export interface ChartTable {
  head: readonly string[];
  rows: readonly (readonly (string | number)[])[];
}

export interface ChartProps {
  /** The id of the heading, which names the chart. */
  id: string;
  /** The question the chart answers. It is the chart's title. */
  question: string;
  /** The answer in a sentence, so the chart can be read without reading the chart. */
  answer: ReactNode;
  /** Left out when the chart is itself a list of numbers. */
  table?: ChartTable;
  className?: string;
  children: ReactNode;
}

/**
 * The frame of a chart: the question it answers, the answer in words, and
 * the picture. The picture and its table have the same height, so nothing
 * around the chart moves when one replaces the other.
 */
/** A table is never shorter than this, whatever the picture measured. */
const MIN_TABLE_HEIGHT = 132;

export function Chart({ id, question, answer, table, className, children }: ChartProps) {
  // The height the picture had when it was swapped for the table, so that the table takes the same room.
  const [tableHeight, setTableHeight] = useState<number | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const asTable = tableHeight !== null;
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex min-w-0 flex-col rounded-xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--border-subtle)]',
        className,
      )}
    >
      <header className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="font-semibold">
            {question}
          </h2>
          <p className="text-sm text-muted">{answer}</p>
        </div>
        {table !== undefined && (
          <button
            type="button"
            aria-pressed={asTable}
            className="flex-none cursor-pointer rounded-sm text-sm text-muted underline-offset-2 hover:text-fg hover:underline"
            onClick={() => {
              setTableHeight(
                asTable ? null : Math.max(MIN_TABLE_HEIGHT, body.current?.offsetHeight ?? 0),
              );
            }}
          >
            {asTable ? 'Show as chart' : 'Show as table'}
          </button>
        )}
      </header>
      <div ref={body} className="min-h-0 flex-1">
        {asTable && table !== undefined ? (
          // A table longer than the picture scrolls in its place, so the keyboard has to be able to get to it.
          <div
            role="group"
            aria-label={`${question} As a table`}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            className="overflow-auto"
            style={{ height: tableHeight }}
          >
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  {table.head.map((name, index) => (
                    <th
                      key={name}
                      scope="col"
                      className={cn('py-1 font-medium', index > 0 && 'pl-4 text-right')}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, at) => (
                  <tr key={at} className="border-b border-line-subtle">
                    {row.map((value, index) =>
                      index === 0 ? (
                        <th key={index} scope="row" className="py-1 text-left font-normal">
                          {value}
                        </th>
                      ) : (
                        <td key={index} className="py-1 pl-4 text-right">
                          {typeof value === 'number' ? value.toLocaleString('en') : value}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

interface Tip {
  text: string;
  x: number;
  y: number;
  /** The width of the picture, to keep the label inside it. */
  width: number;
}

/**
 * Shows the value of the mark under the pointer. A mark names its value in
 * `data-tip`; the same value is in the chart's table for those without a
 * pointer.
 */
export function Hover({ className, children }: { className?: string; children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null);
  return (
    <div
      className={cn('relative', className)}
      onPointerMove={(event) => {
        const mark = event.target instanceof Element ? event.target.closest('[data-tip]') : null;
        const text = mark?.getAttribute('data-tip');
        if (text === null || text === undefined) {
          setTip(null);
          return;
        }
        const box = event.currentTarget.getBoundingClientRect();
        setTip({ text, x: event.clientX - box.left, y: event.clientY - box.top, width: box.width });
      }}
      onPointerLeave={() => {
        setTip(null);
      }}
    >
      {children}
      {tip !== null && (
        <div
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-10 -translate-y-full rounded-lg bg-fg px-2 py-1 text-sm whitespace-nowrap text-bg shadow-popover',
            // Near an edge the label hangs to the inside, so it never leaves the picture.
            tip.x < 90 ? '' : tip.x > tip.width - 90 ? '-translate-x-full' : '-translate-x-1/2',
          )}
          style={{ left: tip.x, top: tip.y - 10 }}
        >
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** The media query's list, or nothing where the window has no media queries at all. */
const media = (query: string) =>
  (window.matchMedia as ((query: string) => MediaQueryList) | undefined)?.(query);

/** True while the window matches the media query. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = media(query);
      list?.addEventListener('change', changed);
      return () => {
        list?.removeEventListener('change', changed);
      };
    },
    () => media(query)?.matches ?? false,
  );
}

/** A value with its unit, for the head of a chart that is mostly one number. */
export function Figure({ value, unit }: { value: string; unit?: string }) {
  return (
    <p className="flex items-baseline gap-2">
      <span className="text-xl font-semibold tracking-[-0.01em]">{value}</span>
      {unit !== undefined && <span className="text-sm text-muted">{unit}</span>}
    </p>
  );
}
