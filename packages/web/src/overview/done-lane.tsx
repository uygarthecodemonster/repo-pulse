import type { DoneItem, WeekDay } from '@repo-pulse/shared';
import { Link } from 'react-router';
import { useArrivals } from '../lib/arrivals';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { Glyph } from '../ui/glyph';
import {
  brickDays,
  BRICKS_PER_ROW,
  localDay,
  shortName,
  weekTotals,
  type BrickKind,
} from './logic';
import { Age } from '../ui/age';
import { Lane, LaneCount } from './parts';

/**
 * A merge is solid, a mission a diamond, a review an outline, a cleared
 * problem or a release round, a commit pale.
 */
const BRICK: Record<BrickKind, string> = {
  merged: 'fill-ok',
  mission: 'fill-ok',
  review: 'fill-surface stroke-ok stroke-[1.5]',
  cleared: 'fill-ok',
  commit: 'fill-ok/40',
};

const SIZE = 10;
const GAP = 2;
const STEP = SIZE + GAP;
const COLUMN = BRICKS_PER_ROW * STEP - GAP;

/**
 * One brick in a square of {@link SIZE} at `x`, `y`. Each kind has its own
 * shape as well as its own fill, so the kinds can be told apart without
 * colour: the outline of a review is kept inside the square, and a
 * mission's diamond is a square turned on its corner.
 */
function Brick({ kind, x, y }: { kind: BrickKind; x: number; y: number }) {
  if (kind === 'mission') {
    const side = SIZE / Math.SQRT2;
    const offset = (SIZE - side) / 2;
    return (
      <rect
        className={BRICK[kind]}
        x={x + offset}
        y={y + offset}
        width={side}
        height={side}
        rx={1}
        transform={`rotate(45 ${x + SIZE / 2} ${y + SIZE / 2})`}
      />
    );
  }
  const inset = kind === 'review' ? 0.75 : 0;
  return (
    <rect
      className={BRICK[kind]}
      x={x + inset}
      y={y + inset}
      width={SIZE - 2 * inset}
      height={SIZE - 2 * inset}
      rx={kind === 'cleared' ? SIZE / 2 : 2}
    />
  );
}

/**
 * The week as stacks of bricks: one brick per thing done, a stack per day.
 * It only grows. A quiet day is an empty place, not a zero, and the days to
 * come are not drawn at all.
 */
export interface BricksProps {
  week: readonly WeekDay[];
  now: Date;
  /** For a week that is over: no day of it is today, and it is not "since Monday". */
  past?: boolean;
  className?: string;
}

export function Bricks({ week, now, past = false, className }: BricksProps) {
  // No day of a week that is over is later than the last day there can be.
  const days = brickDays(week, past ? '9999-12-31' : localDay(now));
  const totals = weekTotals(week);
  const rows = Math.max(2, ...days.map((day) => Math.ceil(day.bricks.length / BRICKS_PER_ROW)));
  const height = rows * STEP - GAP;
  const said = [
    plural(totals.commits, 'commit'),
    plural(totals.merged, 'pull request merged', 'pull requests merged'),
    // Said only when there is one: without Conductor there never is.
    totals.missions > 0 && plural(totals.missions, 'mission finished', 'missions finished'),
    plural(totals.reviews, 'review'),
    plural(totals.cleared, 'problem cleared', 'problems cleared'),
    // A release is drawn round with what was cleared, but it is not a problem.
    totals.released > 0 && plural(totals.released, 'release'),
  ]
    .filter((part) => part !== false)
    .join(', ');

  // A kind with nothing this week has no bricks, so it has no place in the key to them.
  // The round ones are counted and worded as the weekly review counts them.
  const round = totals.cleared + totals.released;
  const legend = (
    [
      ['merged', totals.merged, `${totals.merged} merged`],
      ['mission', totals.missions, plural(totals.missions, 'mission')],
      ['review', totals.reviews, plural(totals.reviews, 'review')],
      ['cleared', round, `${String(round)} cleared or released`],
      ['commit', totals.commits, plural(totals.commits, 'commit')],
    ] satisfies [BrickKind, number, string][]
  ).filter(([, count]) => count > 0);

  return (
    <figure className={cn('rounded-lg bg-surface px-4 py-3', className)}>
      <figcaption className="mb-3 text-sm font-semibold">
        {past ? 'Built that week' : 'Built this week'}
      </figcaption>
      <ol
        aria-label={`${past ? 'From Monday to Sunday' : 'Since Monday'}: ${said}.`}
        className="grid grid-cols-7 items-end gap-x-3 max-sm:gap-x-2"
      >
        {days.map((day) => (
          <li key={day.day} className="grid justify-items-center gap-1" aria-hidden>
            {day.more > 0 && <span className="text-xs text-muted">+{day.more}</span>}
            <svg viewBox={`0 0 ${COLUMN} ${height}`} className="h-auto w-full">
              {day.bricks.map((kind, index) => (
                <Brick
                  key={index}
                  kind={kind}
                  x={(index % BRICKS_PER_ROW) * STEP}
                  y={height - SIZE - Math.floor(index / BRICKS_PER_ROW) * STEP}
                />
              ))}
            </svg>
            <span className={cn('text-xs', day.today ? 'font-bold text-fg' : 'text-muted')}>
              {day.label}
            </span>
          </li>
        ))}
      </ol>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {legend.map(([kind, , text]) => (
          <li key={kind} className="flex items-center gap-1.5 whitespace-nowrap">
            <svg width="9" height="9" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
              <Brick kind={kind} x={0} y={0} />
            </svg>
            {text}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** How many finished things are listed under the picture. The rest are one link away. */
const LISTED = 6;

export interface DoneLaneProps {
  done: readonly DoneItem[];
  /** The week's picture. Left out where the page has no days to draw. */
  week?: readonly WeekDay[];
  filtered: boolean;
  /** Where the rest of the week's list is. */
  allHref?: string;
  now: Date;
}

/** The third zone: what was finished this week. It is small, because it needs nothing. */
export function DoneLane({ done, week, filtered, allHref = '/activity?me=1', now }: DoneLaneProps) {
  const repos = new Set(done.map((item) => item.repo)).size;
  const shown = done.slice(0, LISTED);
  const arrived = useArrivals(done.map((item) => item.id));
  return (
    <Lane
      zone="done"
      id="lane-done"
      head={<LaneCount value={done.length} className="text-ok-fg" />}
      title="Done this week"
      summary={
        filtered
          ? 'In this repository'
          : done.length === 0
            ? 'The week has just begun'
            : `Across ${plural(repos, 'repository', 'repositories')}`
      }
    >
      {week !== undefined && <Bricks week={week} now={now} className="mb-2" />}
      {shown.length > 0 && (
        <ul className="rounded-lg bg-surface py-1">
          {shown.map((item) => (
            <li
              key={item.id}
              className={cn(
                'flex min-h-[34px] items-center gap-2 px-3 text-sm',
                arrived.has(item.id) && 'fresh',
              )}
            >
              <Glyph kind="ok" />
              <p className="min-w-0 flex-1 truncate">
                {item.url === null ? (
                  item.title
                ) : (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {item.title}
                  </a>
                )}
              </p>
              {!filtered && (
                <span className="flex-none text-xs text-muted max-sm:hidden">
                  <span className="mono">{shortName(item.repo)}</span>
                </span>
              )}
              <Age at={item.at} now={now} className="min-w-[30px] text-right" />
            </li>
          ))}
          {done.length > shown.length && (
            <li className="flex min-h-[34px] items-center px-3 pl-9 text-sm">
              <Link to={allHref} className="text-muted hover:text-fg hover:underline">
                All {done.length} this week
              </Link>
            </li>
          )}
        </ul>
      )}
    </Lane>
  );
}
