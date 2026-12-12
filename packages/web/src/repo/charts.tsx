import type { CiRun } from '@repo-pulse/shared';
import { duration, plural } from '../lib/time';
import { Age } from '../ui/age';
import { Glyph } from '../ui/glyph';
import { Nothing } from './blocks';
import { ciTrend, weekStarts } from './logic';

const DIRECTION = {
  slower: 'Runs are getting slower.',
  faster: 'Runs are getting faster.',
  steady: 'Run times are steady.',
} as const;

const HEIGHT = 56;
const STEP = 10;
const BAR = 7;

/**
 * How long each finished run took, oldest first. A failed run is drawn in
 * the fail colour and stands on a mark of its own, so it can be told from
 * the others without colour.
 */
function Trend({ runs }: { runs: readonly CiRun[] }) {
  const trend = ciTrend(runs);
  if (trend.bars.length < 2 || trend.median === null || trend.latest === null) return null;
  const top = Math.max(...trend.bars.map((bar) => bar.seconds), 1);
  const said = [
    `${plural(trend.bars.length, 'run')}, oldest first`,
    `typically ${duration(trend.median)}`,
    `the latest took ${duration(trend.latest)}`,
    trend.failed > 0 ? `${trend.failed} failed` : null,
  ]
    .filter((part) => part !== null)
    .join('; ');
  return (
    <figure className="px-2 py-3">
      <figcaption className="mb-2 text-sm">
        <span className="font-medium">
          {trend.direction === null ? 'How long do runs take?' : DIRECTION[trend.direction]}
        </span>{' '}
        <span className="text-muted">
          Typically {duration(trend.median)}, latest {duration(trend.latest)}.
        </span>
      </figcaption>
      <svg
        width={trend.bars.length * STEP}
        height={HEIGHT + 8}
        role="img"
        aria-label={`${said}.`}
        className="max-w-full"
      >
        {trend.bars.map((bar, index) => {
          const height = Math.max(2, Math.round((bar.seconds / top) * HEIGHT));
          return (
            <g key={bar.id}>
              <title>{`${duration(bar.seconds)}${bar.failed ? ', failed' : ''}`}</title>
              <rect
                x={index * STEP}
                y={HEIGHT - height}
                width={BAR}
                height={height}
                rx={1}
                className={bar.failed ? 'fill-fail' : 'fill-series-other'}
              />
              {bar.failed && (
                <rect
                  x={index * STEP}
                  y={HEIGHT + 4}
                  width={BAR}
                  height={3}
                  className="fill-fail"
                />
              )}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

const WORD = {
  failing: 'Failed',
  passing: 'Passed',
  running: 'Running',
  none: 'No result',
} as const;
const GLYPH = { failing: 'fail', passing: 'ok', running: 'run', none: 'none' } as const;
const LISTED = 8;

/** The workflow runs of a repository: how long they take, then the newest of them. */
export function CiHistory({ runs, now }: { runs: readonly CiRun[]; now: Date }) {
  if (runs.length === 0)
    return <Nothing>No workflow run has been read for this repository.</Nothing>;
  return (
    <>
      <Trend runs={runs} />
      <ul className="border-t border-line-subtle">
        {runs.slice(0, LISTED).map((run) => (
          <li
            key={run.id}
            className="flex min-h-9 items-center gap-3 border-b border-line-subtle px-2 py-1 text-sm"
          >
            <Glyph kind={GLYPH[run.state]} />
            <span
              className={
                run.state === 'failing' ? 'w-16 flex-none font-medium' : 'w-16 flex-none text-muted'
              }
            >
              {WORD[run.state]}
            </span>
            <a
              href={run.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 truncate hover:underline"
            >
              {run.workflow}
              {run.branch !== null && (
                <>
                  {' '}
                  <span className="text-muted">on</span> <span className="mono">{run.branch}</span>
                </>
              )}
            </a>
            {run.durationSeconds !== null && (
              <span className="flex-none text-muted max-sm:hidden">
                {duration(run.durationSeconds)}
              </span>
            )}
            <Age at={run.updatedAt} now={now} className="min-w-[30px] text-right" />
          </li>
        ))}
      </ul>
    </>
  );
}

const WEEK_STEP = 22;
const WEEK_BAR = 16;
const WEEKS_HEIGHT = 64;

/** The user's commits here in each of the last twelve weeks. A week without any has no bar. */
export function CommitWeeks({ weeks, now }: { weeks: readonly number[]; now: Date }) {
  const total = weeks.reduce((sum, count) => sum + count, 0);
  if (total === 0) return <Nothing>No commit of yours in the last {weeks.length} weeks.</Nothing>;
  const top = Math.max(...weeks);
  const starts = weekStarts(now, weeks.length);
  return (
    <figure className="px-2 py-3">
      <figcaption className="mb-2 text-sm">
        <span className="font-medium">How much have I committed here?</span>{' '}
        <span className="text-muted">
          {plural(total, 'commit')} in {weeks.length} weeks, {top} in the busiest.
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${weeks.length * WEEK_STEP - (WEEK_STEP - WEEK_BAR)} ${WEEKS_HEIGHT}`}
        role="img"
        aria-label={`${plural(total, 'commit')} of yours in ${weeks.length} weeks, week by week: ${weeks.join(', ')}.`}
        className="h-auto w-full max-w-[420px]"
      >
        {weeks.map((count, index) => {
          if (count === 0) return null;
          const height = Math.max(2, Math.round((count / top) * WEEKS_HEIGHT));
          return (
            <rect
              key={index}
              x={index * WEEK_STEP}
              y={WEEKS_HEIGHT - height}
              width={WEEK_BAR}
              height={height}
              rx={2}
              className={index === weeks.length - 1 ? 'fill-heat-4' : 'fill-heat-3'}
            >
              <title>{`Week of ${starts[index] ?? ''}: ${plural(count, 'commit')}`}</title>
            </rect>
          );
        })}
      </svg>
      <p
        className="mt-1 flex max-w-[420px] justify-between border-t border-line pt-1 text-xs text-muted"
        aria-hidden
      >
        <span>{starts[0]}</span>
        <span>This week</span>
      </p>
    </figure>
  );
}
