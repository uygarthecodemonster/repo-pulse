import type { Agents } from '@repo-pulse/shared';
import { Link } from 'react-router';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { repoPath } from '../repos/marks';
import { Chart, Hover } from '../stats/chart';
import { Columns, Ends, PICTURE } from '../stats/charts';
import { shortDay } from '../stats/logic';
import { barWords, commitSplit, hoursWords, timelineLayout } from './logic';

const weekOf = (week: string) => `week of ${shortDay(week)}`;
const hoursOf = (hours: number) => `${hoursWords(hours)} ${hours === 1 ? 'hour' : 'hours'}`;

/** When agents were at work in each repository over the last seven days: a row each, on one line of time. */
export function Timeline({ timeline }: { timeline: Agents['timeline'] }) {
  const { rows, days, hours } = timelineLayout(timeline);
  const busiest = rows[0];
  return (
    <Chart
      id="chart-agent-timeline"
      question="When were agents at work?"
      answer={
        busiest === undefined
          ? 'No agent was at work in the last seven days.'
          : `${hoursOf(hours)} in ${plural(rows.length, 'repository', 'repositories')} over the last seven days, most of them in ${busiest.name}.`
      }
      table={{
        head: ['Repository', 'Sessions', 'Hours'],
        rows: rows.map((row) => [row.name, row.sessions, hoursWords(row.hours)]),
      }}
    >
      <Hover>
        <ul
          className="grid gap-1"
          aria-label="Stretches of agent work for each repository, the last seven days, oldest first"
        >
          {rows.map((row) => (
            <li key={row.repo ?? row.name} className="flex items-center gap-3 text-sm">
              <span className="w-36 flex-none truncate max-sm:w-24">
                {row.repo === null ? (
                  <span className="mono text-muted">{row.name}</span>
                ) : (
                  <Link to={repoPath(row.repo)} className="mono hover:underline">
                    {row.name}
                  </Link>
                )}
              </span>
              <span className="relative h-5 flex-1 rounded-sm bg-inset">
                {days.map((day) => (
                  <span
                    key={day.left}
                    className="absolute inset-y-0 w-px bg-line-subtle"
                    style={{ left: `${String(day.left)}%` }}
                  />
                ))}
                {row.bars.map((bar) => (
                  <span
                    key={bar.from}
                    data-tip={`${row.name}: ${barWords(bar)}`}
                    // Short stretches stay wide enough to see and to point at.
                    className="absolute inset-y-0.5 min-w-1 rounded-sm bg-series-1"
                    style={{ left: `${String(bar.left)}%`, width: `${String(bar.width)}%` }}
                  />
                ))}
              </span>
              <span className="w-12 flex-none text-right text-muted">
                {hoursWords(row.hours)} h
              </span>
            </li>
          ))}
        </ul>
        {rows.length > 0 && (
          <div className="mt-1 flex gap-3 text-xs text-muted" aria-hidden>
            <span className="w-36 flex-none max-sm:w-24" />
            <span className="relative h-4 flex-1">
              {days.map((day) => (
                <span
                  key={day.left}
                  className="absolute pl-1"
                  style={{ left: `${String(day.left)}%` }}
                >
                  {day.label}
                </span>
              ))}
            </span>
            <span className="w-12 flex-none" />
          </div>
        )}
      </Hover>
    </Chart>
  );
}

/** Hours in which agents were active, a column per week. */
export function HoursChart({ weeks }: { weeks: Agents['weeks'] }) {
  const hours = weeks.map((week) => week.hours);
  const total = hours.reduce((sum, value) => sum + value, 0);
  const top = Math.max(1, ...hours);
  const latest = weeks.at(-1);
  return (
    <Chart
      id="chart-agent-hours"
      question="How many hours did agents work?"
      answer={
        total === 0 || latest === undefined
          ? 'No agent was at work in the last twelve weeks.'
          : `${hoursOf(latest.hours)} this week, ${hoursWords(total)} in twelve weeks. Pauses of more than a few minutes are left out.`
      }
      table={{
        head: ['Week of', 'Hours', 'Sessions'],
        rows: weeks.map((week) => [shortDay(week.week), hoursWords(week.hours), week.sessions]),
      }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col')}>
        <div
          role="img"
          aria-label={`Agent hours per week, twelve weeks, oldest first. ${hoursWords(total)} hours in all.`}
          className="relative flex min-h-0 flex-1 pl-9"
        >
          <Columns
            values={hours}
            top={top}
            tip={(value, index) =>
              `${hoursOf(value)} in ${plural(weeks[index]?.sessions ?? 0, 'session')}, ${weekOf(weeks[index]?.week ?? '')}`
            }
            className="min-h-0 flex-1"
          />
          <span className="pointer-events-none absolute top-0 left-0 text-xs text-muted">
            {hoursWords(top)} h
          </span>
        </div>
        <Ends first={shortDay(weeks[0]?.week ?? '')} last="This week" />
      </Hover>
    </Chart>
  );
}

/** A square of a series' colour with its name, for a chart with more than one series. */
function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={cn('size-2.5 rounded-sm', className)} />
      {children}
    </span>
  );
}

/**
 * The user's commits per week, split into the ones likely made by an agent
 * and the others. It is an estimate, and the chart says so wherever it
 * names the number.
 */
export function CommitsChart({ weeks }: { weeks: Agents['weeks'] }) {
  const { agent, other, percent } = commitSplit(weeks);
  const top = Math.max(1, ...weeks.map((week) => week.agentCommits + week.otherCommits));
  return (
    <Chart
      id="chart-agent-commits"
      question="How much of my work did agents commit?"
      answer={
        percent === null
          ? 'No commit of yours in the last twelve weeks.'
          : `About ${String(percent)}%: ${agent.toLocaleString('en')} of ${plural(agent + other, 'commit')} in twelve weeks were likely made by an agent. An estimate, from when sessions were active in the same repository.`
      }
      table={{
        head: ['Week of', 'Likely agent-made', 'Other'],
        rows: weeks.map((week) => [shortDay(week.week), week.agentCommits, week.otherCommits]),
      }}
    >
      <Hover className={cn(PICTURE, 'flex flex-col')}>
        <p className="mb-2 flex gap-4 text-xs text-muted">
          <Key className="bg-series-1">Likely agent-made</Key>
          <Key className="bg-series-other">Other</Key>
        </p>
        <div
          role="img"
          aria-label={`Commits per week, split into likely agent-made and other, twelve weeks, oldest first. ${String(agent)} likely agent-made, ${String(other)} other.`}
          className="relative flex min-h-0 flex-1 items-end gap-0.5 pl-9"
        >
          {weeks.map((week) => {
            const count = week.agentCommits + week.otherCommits;
            return (
              <div
                key={week.week}
                className="flex h-full flex-1 items-end"
                data-tip={`${String(week.agentCommits)} likely agent-made, ${String(week.otherCommits)} other, ${weekOf(week.week)}`}
              >
                {/* The other commits stand on the agents', with the surface between the two. */}
                <div
                  className="flex w-full flex-col gap-0.5"
                  style={{
                    height: `${String(count === 0 ? 0 : Math.max(3, (count / top) * 100))}%`,
                  }}
                >
                  {week.otherCommits > 0 && (
                    <div
                      className="min-h-px w-full rounded-t-sm bg-series-other"
                      style={{ flex: `${String(week.otherCommits)} 0 0` }}
                    />
                  )}
                  {week.agentCommits > 0 && (
                    <div
                      className={cn(
                        'min-h-px w-full bg-series-1',
                        week.otherCommits === 0 && 'rounded-t-sm',
                      )}
                      style={{ flex: `${String(week.agentCommits)} 0 0` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
          <span className="pointer-events-none absolute top-0 left-0 text-xs text-muted">
            {top}
          </span>
        </div>
        <Ends first={shortDay(weeks[0]?.week ?? '')} last="This week" />
      </Hover>
    </Chart>
  );
}
