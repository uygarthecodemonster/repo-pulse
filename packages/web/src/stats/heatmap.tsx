import type { Stats } from '@repo-pulse/shared';
import { plural } from '../lib/time';
import { Chart, Figure, Hover, useMedia, type ChartTable } from './chart';
import { dayOf, heatLayout, longDay, shortDay, type HeatLevel } from './logic';

const CELL = 11;
const STEP = 14;
const GUTTER = 30;
const TOP = 18;
/** On a phone the picture is the last months only, so a day stays large enough to see. */
const PHONE_WEEKS = 21;

const LEVEL: Record<HeatLevel, string> = {
  0: 'fill-inset',
  1: 'fill-heat-1',
  2: 'fill-heat-2',
  3: 'fill-heat-3',
  4: 'fill-heat-4',
};

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

/** The same year, month by month. */
function monthTable(days: Stats['heatmap']['days']): ChartTable {
  const months = new Map<string, { commits: number; active: number }>();
  for (const day of days) {
    const name = MONTH.format(dayOf(day.day));
    const month = months.get(name) ?? { commits: 0, active: 0 };
    month.commits += day.commits;
    month.active += day.commits > 0 ? 1 : 0;
    months.set(name, month);
  }
  return {
    head: ['Month', 'Commits', 'Days with commits'],
    rows: [...months].map(([name, month]) => [name, month.commits, month.active]),
  };
}

/**
 * The year's progress picture: a cell per day, darker for more commits. A
 * day without commits is an empty cell, drawn as nothing more than its place.
 */
export function Heatmap({ heatmap, className }: { heatmap: Stats['heatmap']; className?: string }) {
  const narrow = useMedia('(max-width: 719px)');
  const layout = heatLayout(heatmap.days, narrow ? PHONE_WEEKS : undefined);
  const width = GUTTER + layout.weeks * STEP;
  const height = TOP + 7 * STEP;
  const first = heatmap.days[0]?.day;
  const answer =
    heatmap.total === 0
      ? 'No commit of yours in the last year yet.'
      : `${plural(heatmap.total, 'commit')} on ${plural(
          heatmap.days.filter((day) => day.commits > 0).length,
          'day',
        )}${first === undefined ? '' : ` since ${shortDay(first)}`}.`;

  return (
    <Chart
      id="chart-year"
      question="What did I build this year?"
      answer={answer}
      table={monthTable(heatmap.days)}
      className={className}
    >
      <div className="flex min-h-[132px] flex-wrap items-start gap-x-10 gap-y-4">
        <Hover className="max-w-full">
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Your commits on each day${narrow ? ` of the last ${layout.weeks} weeks` : ' of the last year'}, a column per week. ${answer}`}
            className="block h-auto max-w-full"
          >
            {layout.months.map((month) => (
              <text
                key={month.week}
                x={GUTTER + month.week * STEP}
                y={11}
                className="fill-muted text-xs"
              >
                {month.label}
              </text>
            ))}
            {['Mon', 'Wed', 'Fri'].map((name, index) => (
              <text key={name} x={0} y={TOP + index * 2 * STEP + 10} className="fill-muted text-xs">
                {name}
              </text>
            ))}
            {layout.cells.map((cell) => (
              <rect
                key={cell.day}
                x={GUTTER + cell.week * STEP}
                y={TOP + cell.weekday * STEP}
                width={CELL}
                height={CELL}
                rx={2}
                className={LEVEL[cell.level]}
                data-tip={`${cell.commits === 0 ? 'No commits' : plural(cell.commits, 'commit')} on ${longDay(cell.day)}`}
              />
            ))}
          </svg>
          <p className="mt-2 flex items-center gap-1 pl-[30px] text-xs text-muted" aria-hidden>
            <span className="mr-1">Fewer</span>
            {([0, 1, 2, 3, 4] as const).map((level) => (
              <svg key={level} width={CELL} height={CELL}>
                <rect width={CELL} height={CELL} rx={2} className={LEVEL[level]} />
              </svg>
            ))}
            <span className="ml-1">More</span>
          </p>
        </Hover>
        {layout.busiest !== null && (
          <dl className="grid gap-3">
            <div>
              <dt className="text-sm text-muted">Days with commits{narrow && ', shown here'}</dt>
              <dd>
                <Figure
                  value={layout.activeDays.toLocaleString('en')}
                  unit={`of ${layout.cells.length}`}
                />
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Busiest day</dt>
              <dd>
                <Figure
                  value={plural(layout.busiest.commits, 'commit')}
                  unit={`on ${shortDay(layout.busiest.day)}`}
                />
              </dd>
            </div>
          </dl>
        )}
      </div>
    </Chart>
  );
}
