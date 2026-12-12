import type { Stats } from '@repo-pulse/shared';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { Chart, Figure, Hover } from './chart';
import { busiestHours, repoWeeks, shortCount, shortDay, spanWords, weekStrip } from './logic';

/** The height every chart's picture has, whether it is loading, empty or full. */
export const PICTURE = 'h-[176px]';

/** The share of a height a value takes. Anything above zero stays visible. */
const share = (value: number, top: number) => (value <= 0 ? 0 : Math.max(2, (value / top) * 100));

interface ColumnsProps {
  values: readonly number[];
  top: number;
  /** What the pointer shows for a column. */
  tip: (value: number, index: number) => string;
  /** Hangs the columns down from the top edge: for what is drawn below a zero line. */
  down?: boolean;
  bar?: string;
  /** How much of a shared height the columns take, as a share of growth. */
  grow?: number;
  className?: string;
}

/** Columns standing on a baseline. A value of zero has no column. */
export function Columns({
  values,
  top,
  tip,
  down = false,
  bar = 'bg-series-1',
  grow,
  className,
}: ColumnsProps) {
  return (
    <div
      className={cn('flex gap-0.5', down ? 'items-start' : 'items-end', className)}
      style={grow === undefined ? undefined : { flex: `${grow} 0 0` }}
    >
      {values.map((value, index) => (
        <div
          key={index}
          className={cn('flex h-full flex-1', down ? 'items-start' : 'items-end')}
          data-tip={tip(value, index)}
        >
          <div
            className={cn('w-full', down ? 'rounded-b-sm' : 'rounded-t-sm', bar)}
            style={{ height: `${share(value, top)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

/** The labels under a row of columns: the first and the last, which is all an even run of weeks needs. */
export function Ends({ first, last }: { first: string; last: string }) {
  return (
    <p
      className="mt-1 flex justify-between border-t border-line pt-1 text-xs text-muted"
      aria-hidden
    >
      <span>{first}</span>
      <span>{last}</span>
    </p>
  );
}

const weekOf = (weeks: readonly string[], index: number) =>
  `week of ${shortDay(weeks[index] ?? '')}`;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** Commits per repository per week: the same small chart for each repository, all drawn against one scale. */
export function RepoWeeksChart({ weekly }: { weekly: Stats['weekly'] }) {
  const { rows, top, total } = repoWeeks(weekly);
  const busiest = rows[0];
  return (
    <Chart
      id="chart-repos"
      question="Where did my commits go?"
      answer={
        busiest === undefined
          ? 'No commit of yours in the last twelve weeks.'
          : `${plural(total, 'commit')} in twelve weeks, most of them in ${busiest.name}.`
      }
      table={{
        head: ['Repository', ...weekly.weeks.map(shortDay), 'Total'],
        rows: rows.map((row) => [row.name, ...row.counts, row.total]),
      }}
    >
      <Hover className={PICTURE}>
        <ul
          className="grid h-full content-start gap-1"
          aria-label="Commits per week for each repository, twelve weeks, oldest first"
        >
          {rows.map((row) => (
            <li key={row.repo} className="flex items-center gap-3 text-sm">
              <span className="w-[34%] flex-none truncate">
                {row.repo === '' ? (
                  <span className="text-muted">{row.name}</span>
                ) : (
                  <span className="mono">{row.name}</span>
                )}
              </span>
              <Columns
                values={row.counts}
                top={top}
                tip={(value, index) =>
                  `${row.name}, ${weekOf(weekly.weeks, index)}: ${plural(value, 'commit')}`
                }
                className="h-5 flex-1"
              />
              <span className="w-8 flex-none text-right text-muted">{row.total}</span>
            </li>
          ))}
        </ul>
      </Hover>
    </Chart>
  );
}

/** Lines added above a zero line and removed below it, so the position carries the sign. */
export function LinesChart({ lines }: { lines: Stats['lines'] }) {
  const [added, removed] = [sum(lines.added), sum(lines.removed)];
  const [up, down] = [Math.max(1, ...lines.added), Math.max(1, ...lines.removed)];
  return (
    <Chart
      id="chart-lines"
      question="How much code did I add and remove?"
      answer={
        added + removed === 0
          ? 'No line of yours changed in the last twelve weeks.'
          : `+${added.toLocaleString('en')} and −${removed.toLocaleString('en')} lines in twelve weeks.`
      }
      table={{
        head: ['Week of', 'Added', 'Removed'],
        rows: lines.weeks.map((week, index) => [
          shortDay(week),
          `+${(lines.added[index] ?? 0).toLocaleString('en')}`,
          `−${(lines.removed[index] ?? 0).toLocaleString('en')}`,
        ]),
      }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col')}>
        <div
          role="img"
          aria-label={`Lines added and removed per week, twelve weeks, oldest first. +${added.toLocaleString('en')} added, −${removed.toLocaleString('en')} removed.`}
          className="relative flex min-h-0 flex-1 flex-col pl-11"
        >
          <Columns
            values={lines.added}
            top={up}
            tip={(value, index) =>
              `+${value.toLocaleString('en')} lines, ${weekOf(lines.weeks, index)}`
            }
            // Both directions share one scale: each gets the height its largest value needs.
            grow={up}
            className="min-h-0"
          />
          <div className="h-px flex-none bg-line-strong" />
          <Columns
            values={lines.removed}
            top={down}
            down
            bar="bg-series-other"
            tip={(value, index) =>
              `−${value.toLocaleString('en')} lines, ${weekOf(lines.weeks, index)}`
            }
            grow={down}
            className="min-h-0"
          />
          <span className="pointer-events-none absolute top-0 left-0 text-xs text-muted">
            +{shortCount(up)}
          </span>
          <span className="pointer-events-none absolute bottom-0 left-0 text-xs text-muted">
            −{shortCount(down)}
          </span>
        </div>
        <Ends first={shortDay(lines.weeks[0] ?? '')} last="This week" />
      </Hover>
    </Chart>
  );
}

/** Weeks with at least one commit, as history: how many, and the longest run of them. */
export function ActiveWeeksChart({ stats }: { stats: Pick<Stats, 'activeWeeks' | 'heatmap'> }) {
  const { active, of, longest } = stats.activeWeeks;
  const strip = weekStrip(stats.heatmap.days);
  return (
    <Chart
      id="chart-weeks"
      question="How many weeks was I active?"
      answer={
        longest === null
          ? 'No week with a commit in the last year yet.'
          : `The longest run was ${plural(longest.weeks, 'week')}, from ${shortDay(longest.from)} to ${shortDay(longest.to)}.`
      }
      table={{
        head: ['Week of', 'Active'],
        rows: strip.map((week) => [shortDay(week.week), week.active ? 'Yes' : 'No']),
      }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col gap-5')}>
        <Figure value={String(active)} unit={`of ${of} weeks had a commit`} />
        <div>
          <div
            role="img"
            aria-label={`${active} of ${of} weeks had a commit. Each mark is a week, oldest first.`}
            className="flex h-14 gap-0.5"
          >
            {strip.map((week) => {
              const inRun =
                longest !== null && week.week >= longest.from && week.week <= longest.to;
              return (
                <div
                  key={week.week}
                  data-tip={`Week of ${shortDay(week.week)}: ${week.active ? 'active' : 'no commits'}`}
                  className="flex h-full flex-1 flex-col justify-between"
                >
                  <div className={cn('h-11 rounded-sm', week.active ? 'bg-heat-3' : 'bg-inset')} />
                  {/* The longest run is underlined, so it can be found in the strip. */}
                  {inRun && <div className="h-0.5 bg-fg" />}
                </div>
              );
            })}
          </div>
          <Ends first={shortDay(strip[0]?.week ?? '')} last="This week" />
        </div>
      </Hover>
    </Chart>
  );
}

const HOUR_LABELS = ['00:00', '06:00', '12:00', '18:00'];

/** Commits by hour of the day. */
export function HoursChart({ hours }: { hours: Stats['hours'] }) {
  const busiest = busiestHours(hours);
  const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  return (
    <Chart
      id="chart-hours"
      question="When do I commit?"
      answer={
        busiest === null
          ? 'No commit of yours in the last year yet.'
          : `Most often ${busiest.words}: ${Math.round(busiest.share * 100)}% of the year's commits.`
      }
      table={{ head: ['Hour', 'Commits'], rows: hours.map((count, hour) => [clock(hour), count]) }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col')}>
        <Columns
          values={hours}
          top={Math.max(1, ...hours)}
          tip={(value, hour) =>
            `${clock(hour)} to ${clock((hour + 1) % 24)}: ${plural(value, 'commit')}`
          }
          className="min-h-0 flex-1"
        />
        <p
          className="mt-1 grid grid-cols-4 border-t border-line pt-1 text-xs text-muted"
          aria-hidden
        >
          {HOUR_LABELS.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </p>
      </Hover>
    </Chart>
  );
}

interface BarRow {
  name: string;
  value: number;
  /** What stands after the bar. */
  said: string;
  tip: string;
  code?: boolean;
}

/** Rows of a name, a bar and a value, the largest first. The bar's length is the value. */
function BarRows({ rows, label }: { rows: readonly BarRow[]; label: string }) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="grid h-full content-start gap-1.5" aria-label={label}>
      {rows.map((row) => (
        <li key={row.name} className="flex h-5 items-center gap-3 text-sm" data-tip={row.tip}>
          <span className="w-[34%] flex-none truncate">
            {row.code === true ? <span className="mono">{row.name}</span> : row.name}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="h-2 min-w-0.5 flex-none rounded-r-sm bg-series-1"
              style={{ width: `${(row.value / top) * 44}%` }}
            />
            <span className="truncate text-muted">{row.said}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const LISTED = 7;

export function LanguagesChart({ languages }: { languages: Stats['languages'] }) {
  const first = languages[0];
  const total = sum(languages.map((language) => language.commits));
  return (
    <Chart
      id="chart-languages"
      question="Which languages do I work in?"
      answer={
        first === undefined || total === 0
          ? 'No commit of yours in the last year yet.'
          : `Mostly ${first.name}: ${Math.round((first.commits / total) * 100)}% of the year's commits.`
      }
      table={{
        head: ['Language', 'Commits', 'Repositories'],
        rows: languages.map((language) => [language.name, language.commits, language.repos]),
      }}
    >
      <Hover className={PICTURE}>
        <BarRows
          label="Commits by the main language of the repository"
          rows={languages.slice(0, LISTED).map((language) => ({
            name: language.name,
            value: language.commits,
            said: language.commits.toLocaleString('en'),
            tip: `${language.name}: ${plural(language.commits, 'commit')} in ${plural(language.repos, 'repository', 'repositories')}`,
          }))}
        />
      </Hover>
    </Chart>
  );
}

/** How long the user's pull requests took from opened to merged, typically and week by week. */
export function CycleTimeChart({ cycleTime }: { cycleTime: Stats['cycleTime'] }) {
  const medians = cycleTime.weeks.map((week) => week.medianHours ?? 0);
  return (
    <Chart
      id="chart-cycle"
      question="How long do my pull requests take to merge?"
      answer={
        cycleTime.medianHours === null
          ? 'No pull request of yours was merged in the last twelve weeks.'
          : `Typically ${spanWords(cycleTime.medianHours)} from opened to merged, over ${plural(cycleTime.count, 'pull request')}.`
      }
      table={{
        head: ['Week of', 'Typical time', 'Merged'],
        rows: cycleTime.weeks.map((week) => [
          shortDay(week.week),
          week.medianHours === null ? 'None' : spanWords(week.medianHours),
          week.count,
        ]),
      }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col')}>
        {cycleTime.medianHours !== null && (
          <Figure value={spanWords(cycleTime.medianHours)} unit="typical" />
        )}
        <Columns
          values={medians}
          top={Math.max(1, ...medians)}
          tip={(value, index) => {
            const week = cycleTime.weeks[index];
            return week === undefined || week.medianHours === null
              ? `Nothing merged, ${weekOf([week?.week ?? ''], 0)}`
              : `${spanWords(value)}, ${plural(week.count, 'pull request')}, ${weekOf([week.week], 0)}`;
          }}
          className="mt-2 min-h-0 flex-1"
        />
        <Ends first={shortDay(cycleTime.weeks[0]?.week ?? '')} last="This week" />
      </Hover>
    </Chart>
  );
}

/** How long other people waited for the user's review. One number, so no picture. */
export function ReviewChart({ review }: { review: Stats['reviewTurnaround'] }) {
  return (
    <Chart
      id="chart-review"
      question="How long do others wait for my review?"
      answer={
        review.medianHours === null
          ? 'No review of yours has been read yet.'
          : `Counted from the request to your review, over ${plural(review.count, 'review')}.`
      }
    >
      {/* One number needs no room for a picture: the tile is as tall as its row makes it. */}
      {review.medianHours !== null && (
        <Figure value={spanWords(review.medianHours)} unit="typical" />
      )}
    </Chart>
  );
}

export function StarsChart({ stars }: { stars: Stats['stars'] }) {
  const total = sum(stars.map((repo) => repo.stars));
  return (
    <Chart
      id="chart-stars"
      question="Which repositories have stars?"
      answer={
        stars.length === 0
          ? 'None of your public repositories has a star yet.'
          : `${plural(total, 'star')} across ${plural(stars.length, 'public repository', 'public repositories')}.`
      }
      table={{
        head: ['Repository', 'Stars', 'Forks'],
        rows: stars.map((repo) => [repo.repo, repo.stars, repo.forks]),
      }}
    >
      <Hover className={PICTURE}>
        <BarRows
          label="Stars per public repository"
          rows={stars.slice(0, LISTED).map((repo) => ({
            name: repo.repo.split('/')[1] ?? repo.repo,
            value: repo.stars,
            said: `${repo.stars.toLocaleString('en')} · ${plural(repo.forks, 'fork')}`,
            tip: `${repo.repo}: ${plural(repo.stars, 'star')}, ${plural(repo.forks, 'fork')}`,
            code: true,
          }))}
        />
      </Hover>
    </Chart>
  );
}
