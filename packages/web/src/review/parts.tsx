import type { DoneItem, NeedItem, ReviewProject, WeeklyReview } from '@repo-pulse/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../lib/cn';
import { forWords, plural } from '../lib/time';
import { shortName } from '../overview/logic';
import { Chart, Hover } from '../stats/chart';
import { shortDay } from '../stats/logic';
import { ActionButton } from '../ui/action-button';
import { Disc } from '../ui/disc';
import { Glyph } from '../ui/glyph';
import {
  comparisons,
  hours,
  projectHref,
  projectName,
  projectWords,
  type Comparison,
} from './logic';

/** One measure over five weeks: the four before in a quiet colour, the week under review in the series colour. */
function Measure({ comparison }: { comparison: Comparison }) {
  const top = Math.max(1, ...comparison.values);
  const shown = (value: number) =>
    comparison.measure === 'agentHours' ? hours(value) : String(value);
  return (
    // The parent's rows, so that every measure's bars start and end at the same height however its words wrap.
    <div className="row-span-4 grid min-w-0 grid-rows-subgrid">
      <p className="text-sm text-muted">{comparison.label}</p>
      <p className="mb-2 text-xl font-semibold tracking-[-0.01em]">
        {shown(comparison.values.at(-1) ?? 0)}
      </p>
      <div
        role="img"
        aria-label={`${comparison.label}: ${comparison.words}.`}
        className="flex min-h-0 items-end gap-0.5 border-b border-line"
      >
        {comparison.values.map((value, index) => {
          const current = index === comparison.values.length - 1;
          return (
            <div
              key={comparison.weeks[index]}
              className="flex h-full flex-1 items-end"
              data-tip={`Week of ${shortDay(comparison.weeks[index] ?? '')}: ${shown(value)}`}
            >
              <div
                className={cn('w-full rounded-t-sm', current ? 'bg-series-1' : 'bg-series-other')}
                style={{ height: value <= 0 ? 0 : `${String(Math.max(3, (value / top) * 100))}%` }}
              />
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-muted">
        {comparison.usual === null
          ? 'Nothing in the weeks before'
          : `Usually ${shown(comparison.usual)}`}
      </p>
    </div>
  );
}

/** The week beside the four before it. Only the user's own past is on the chart. */
export function CompareChart({ review }: { review: Pick<WeeklyReview, 'totals' | 'previous'> }) {
  const measures = comparisons(review);
  const weeks = [...review.previous, review.totals];
  const shown = (comparison: Comparison, index: number) => {
    const value = comparison.values[index] ?? 0;
    return comparison.measure === 'agentHours' ? hours(value) : value;
  };
  return (
    <Chart
      id="chart-compare"
      question="How does this week sit beside my last four?"
      answer="Each group is five weeks, oldest first. The last column is the week on this page."
      table={{
        head: ['Week of', ...measures.map((comparison) => comparison.label)],
        rows: weeks.map((week, index) => [
          shortDay(week.week),
          ...measures.map((comparison) => shown(comparison, index)),
        ]),
      }}
    >
      <Hover
        className={cn(
          'grid h-[176px] auto-cols-fr grid-flow-col grid-rows-[auto_auto_minmax(0,1fr)_auto]',
          // Four measures share the width of three: a little less room between them.
          measures.length > 3 ? 'gap-x-4 max-sm:gap-x-3' : 'gap-x-6 max-sm:gap-x-4',
        )}
      >
        {measures.map((comparison) => (
          <Measure key={comparison.measure} comparison={comparison} />
        ))}
      </Hover>
    </Chart>
  );
}

/** How many projects are listed before the rest is folded into a line. */
const PROJECTS_LISTED = 8;

/** What was worked on: a bar of commits per project, with agent hours, merges and missions in words beside it. */
export function ProjectsChart({ projects }: { projects: readonly ReviewProject[] }) {
  const top = Math.max(1, ...projects.map((project) => project.commits));
  // A column of missions only where Conductor finished one: without it, it would always be empty.
  const missions = projects.some((project) => project.missions > 0);
  const listed = projects.slice(0, PROJECTS_LISTED);
  const [first] = projects;
  return (
    <Chart
      id="chart-projects"
      question="What did I work on?"
      answer={
        first === undefined
          ? 'Nothing was committed or merged, and no agent worked.'
          : `${plural(projects.length, 'project')}, ${projectName(first.repo)} the most.`
      }
      {...(projects.length > 0 && {
        table: {
          head: ['Project', 'Commits', 'Merged', 'Agent hours', ...(missions ? ['Missions'] : [])],
          rows: projects.map((project) => [
            projectName(project.repo),
            project.commits,
            project.merged,
            hours(project.agentHours),
            ...(missions ? [project.missions] : []),
          ]),
        },
      })}
    >
      {projects.length === 0 ? (
        <p className="py-6 text-sm text-muted">A quiet week is a week of rest.</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-sm max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)]">
          {listed.map((project) => {
            const href = projectHref(project);
            const name = <span className="mono">{projectName(project.repo)}</span>;
            return (
              // One grid for all rows, so that every bar is measured against the same width.
              <li key={project.repo} className="col-span-full grid grid-cols-subgrid items-center">
                <span className="truncate" title={project.repo}>
                  {href === null ? (
                    name
                  ) : (
                    <Link to={href} className="hover:underline">
                      {name}
                    </Link>
                  )}
                </span>
                <span className="flex h-3 items-center" aria-hidden>
                  <span
                    className="h-full rounded-r-sm bg-series-1"
                    style={{
                      width:
                        project.commits === 0
                          ? 0
                          : `${String(Math.max(2, (project.commits / top) * 100))}%`,
                    }}
                  />
                </span>
                <span className="whitespace-nowrap text-muted max-sm:col-span-full">
                  {projectWords(project)}
                </span>
              </li>
            );
          })}
          {projects.length > listed.length && (
            <li className="col-span-full text-muted">
              and {projects.length - listed.length} more in the table
            </li>
          )}
        </ul>
      )}
    </Chart>
  );
}

const ROW = 'flex min-h-[40px] items-center gap-2 rounded-lg bg-surface px-3 py-1.5 text-sm';

/** How many rows a list shows. A review is read, not worked through. */
const LISTED = 8;

function More({ count }: { count: number }) {
  return count > 0 ? <li className="px-3 text-sm text-muted">and {count} more</li> : null;
}

/** Things that were finished: each a line with its repository and, where there is one, its link. */
export function DoneList({ items, empty }: { items: readonly DoneItem[]; empty: string }) {
  if (items.length === 0) return <p className="px-1 text-sm text-muted">{empty}</p>;
  return (
    <ul className="grid grid-cols-1 gap-1">
      {items.slice(0, LISTED).map((item) => (
        <li key={item.id} className={ROW}>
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
          <span className="mono flex-none text-xs text-muted max-sm:hidden">
            {shortName(item.repo)}
          </span>
          <span className="flex-none text-xs text-muted">{shortDay(item.at.slice(0, 10))}</span>
        </li>
      ))}
      <More count={items.length - LISTED} />
    </ul>
  );
}

/** Things that still need the user: each a line that says for how long, with its next step. */
export function NeedList({
  needs,
  empty,
  now,
}: {
  needs: readonly NeedItem[];
  empty: ReactNode;
  now: Date;
}) {
  if (needs.length === 0) return <p className="px-1 text-sm text-muted">{empty}</p>;
  return (
    <ul className="grid grid-cols-1 gap-1">
      {needs.slice(0, LISTED).map((need) => (
        <li key={need.id} className={cn(ROW, 'min-h-[52px] gap-3')}>
          <Disc urgency={need.urgency} kind={need.kind} />
          <div className="min-w-0 flex-1">
            <p className={cn('truncate', need.urgency !== 'later' && 'font-medium')}>
              {need.title}
            </p>
            <p className="truncate text-muted">
              <span className="mono mr-1 text-fg">{shortName(need.repo)}</span> for{' '}
              {forWords(need.since, now)}
            </p>
          </div>
          <ActionButton action={need.primary} compact />
        </li>
      ))}
      <More count={needs.length - LISTED} />
    </ul>
  );
}
