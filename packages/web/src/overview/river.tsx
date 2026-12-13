import type { Stats } from '@repo-pulse/shared';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { RIGHT_EDGE, riverLayout, type RiverBand } from './logic';

/** The busiest repository is the darkest; each one further out is paler. */
const SHADES = [
  'fill-ok',
  'fill-ok/70',
  'fill-ok/50',
  'fill-ok/35',
  'fill-ok/25',
  'fill-ok/15',
  'fill-ok/10',
];
const shade = (band: Pick<RiverBand, 'shade'>) =>
  band.shade === 'rest'
    ? 'fill-inset'
    : (SHADES[Math.min(band.shade, SHADES.length - 1)] ?? 'fill-ok/10');

export interface RiverProps {
  river: Stats['river'];
  /** The repository the page is filtered to. */
  filter: string | null;
  className?: string;
}

/**
 * Twelve weeks of the user's own commits, a band per repository, with a dot
 * for each merged pull request. It is the page's one signature element, and
 * every mark in it is data.
 */
export function River({ river, filter, className }: RiverProps) {
  const layout = riverLayout(river, filter);
  const said = layout.filtered
    ? `${plural(layout.commits, 'commit')} of yours here, against everything else.`
    : `${plural(layout.commits, 'commit')} of yours. Each dot is one of ${plural(layout.mergeCount, 'merge')}.`;

  return (
    <section
      aria-labelledby="river-title"
      className={cn(
        'rounded-xl bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--border-subtle)]',
        className,
      )}
    >
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 id="river-title" className="font-semibold whitespace-nowrap">
          Twelve weeks
        </h2>
        <p className="text-sm text-muted">
          {layout.commits === 0 ? 'No commits of yours yet.' : said}
        </p>
        <ul className="ml-auto flex gap-3 text-xs whitespace-nowrap text-muted max-sm:hidden">
          {layout.key.map((entry) => (
            <li key={entry.name} className="flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <rect width="10" height="10" rx="2" className={shade(entry)} />
              </svg>
              <span className="mono">{entry.name}</span>
            </li>
          ))}
        </ul>
      </header>
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Your commits per day over twelve weeks, a band per repository, with a dot for each merged pull request"
        className="block h-[104px] w-full overflow-visible"
      >
        {layout.weeks.map((week) => (
          <line
            key={week.x}
            x1={week.x}
            x2={week.x}
            y1={0}
            y2={layout.height - 14}
            className="stroke-line-subtle"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {layout.bands.map((band) => (
          <path
            key={band.repo}
            d={band.path}
            className={cn(shade(band), 'stroke-surface stroke-[0.5]')}
            vectorEffect="non-scaling-stroke"
          >
            <title>{band.name}</title>
          </path>
        ))}
      </svg>
      {/* The dots and the labels are drawn over the picture, unstretched, so they stay round and readable. */}
      <div className="pointer-events-none relative -mt-[104px] h-[104px]" aria-hidden>
        {layout.merges.map((merge, index) => (
          <span
            key={index}
            className="absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg"
            style={{ left: `${(merge.x / layout.width) * 100}%`, top: merge.y }}
          />
        ))}
        {layout.weeks.map((week) => {
          if (week.label === null) return null;
          // A label near the right edge is set against the edge, so it never leaves the picture.
          const atEdge = week.x / layout.width > RIGHT_EDGE;
          return (
            <span
              key={week.x}
              className={cn(
                'absolute -bottom-0.5 px-1 text-xs leading-3 whitespace-nowrap text-muted',
                // On a phone it would run into the label at the edge.
                week.crowded && 'max-sm:hidden',
              )}
              style={atEdge ? { right: 0 } : { left: `${(week.x / layout.width) * 100}%` }}
            >
              {week.label}
            </span>
          );
        })}
      </div>
    </section>
  );
}
