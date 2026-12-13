import { REVIEW_WEEKS_BACK, type WeeklyReview } from '@repo-pulse/shared';
import { Link, useSearchParams } from 'react-router';
import { useNow } from '../lib/now';
import { useReview, useStats } from '../lib/queries';
import { plural } from '../lib/time';
import { Bricks } from '../overview/done-lane';
import { Lane, LaneCount } from '../overview/parts';
import { ActiveWeeksChart } from '../stats/charts';
import { buttonClass } from '../ui/button';
import { Glyph } from '../ui/glyph';
import { headline, rangeWords, takeAlong, weekName } from './logic';
import { CompareChart, DoneList, NeedList, ProjectsChart } from './parts';

const PAIR = 'grid grid-cols-2 gap-4 max-md:grid-cols-1 max-sm:gap-3';

/** The shape of the page before its first answer: the same blocks, at the same heights. */
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the review" className="grid gap-4">
      <div className={PAIR}>
        <div className="h-[268px] rounded-xl bg-surface" />
        <div className="h-[268px] rounded-xl bg-surface" />
      </div>
      <div className="h-[220px] rounded-xl bg-surface" />
      <div className={PAIR}>
        <div className="h-[200px] rounded-xl bg-surface" />
        <div className="h-[200px] rounded-xl bg-surface" />
      </div>
    </div>
  );
}

/** The way to the week before and the week after, as links: a week has an address. */
function Weeks({ weeksBack }: { weeksBack: number }) {
  const to = (back: number) => (back === 0 ? '/review' : `/review?back=${String(back)}`);
  const step = (label: string, back: number, possible: boolean) =>
    possible ? (
      <Link to={to(back)} className={buttonClass('quiet')}>
        {label}
      </Link>
    ) : (
      <span className={buttonClass('quiet', 'pointer-events-none opacity-40')} aria-disabled>
        {label}
      </span>
    );
  return (
    <nav aria-label="Weeks" className="flex items-center gap-1">
      {step('Earlier week', weeksBack + 1, weeksBack < REVIEW_WEEKS_BACK)}
      {step('Later week', weeksBack - 1, weeksBack > 0)}
    </nav>
  );
}

function Body({ review, now }: { review: WeeklyReview; now: Date }) {
  const stats = useStats().data;
  const past = review.weeksBack > 0;
  const finished = review.merged.length + review.cleared.length + review.missions.length;
  const missions = review.totals.missions;
  const open = review.atRisk.length + review.stale.length;
  return (
    <div className="grid gap-4 max-sm:gap-3">
      <div>
        <p className="text-lg font-semibold tracking-[-0.01em] text-balance">{headline(review)}</p>
        {open > 0 && (
          <p className="text-sm">
            <a
              href="#lane-open"
              className={
                review.atRisk.length > 0
                  ? 'font-medium text-fail-fg hover:underline'
                  : 'font-medium text-warn-fg hover:underline'
              }
            >
              {takeAlong(review)}
            </a>
          </p>
        )}
      </div>

      <div className={PAIR}>
        <Lane
          zone="done"
          id="lane-built"
          head={<LaneCount value={finished} className="text-ok-fg" />}
          title={past ? 'Finished that week' : 'Finished this week'}
          summary={`${String(review.totals.merged)} merged, ${missions > 0 ? `${plural(missions, 'mission')}, ` : ''}${plural(review.totals.reviewed, 'review')}, ${String(review.totals.cleared + review.totals.released)} cleared or released`}
        >
          <Bricks week={review.days} now={now} past={past} />
        </Lane>
        <CompareChart review={review} />
      </div>

      <div className={PAIR}>
        <ProjectsChart projects={review.projects} />
        {stats !== undefined && <ActiveWeeksChart stats={stats} />}
      </div>

      <Lane
        zone="done"
        id="lane-merged"
        head={<Glyph kind="ok" size={40} />}
        title="Merged and cleared"
        summary="What is finished and stays finished"
      >
        <div className={PAIR}>
          <section aria-labelledby="list-merged" className="min-w-0">
            <h3 id="list-merged" className="mb-2 px-1 text-sm font-semibold">
              Merged <span className="font-normal text-muted">{review.merged.length}</span>
            </h3>
            <DoneList
              items={review.merged}
              empty={
                past
                  ? 'No pull request of yours was merged that week.'
                  : 'No pull request of yours has been merged yet this week.'
              }
            />
          </section>
          <section aria-labelledby="list-cleared" className="min-w-0">
            <h3 id="list-cleared" className="mb-2 px-1 text-sm font-semibold">
              Reviewed, cleared and released{' '}
              <span className="font-normal text-muted">{review.cleared.length}</span>
            </h3>
            <DoneList
              items={review.cleared}
              empty="No review given, problem cleared or release published."
            />
          </section>
        </div>
        {/* Only where Conductor finished something: without it, the list would always be empty. */}
        {review.missions.length > 0 && (
          <section aria-labelledby="list-missions" className="mt-4 min-w-0">
            <h3 id="list-missions" className="mb-2 px-1 text-sm font-semibold">
              Missions finished{' '}
              <span className="font-normal text-muted">{review.missions.length}</span>
            </h3>
            <DoneList items={review.missions} empty="" />
          </section>
        )}
      </Lane>

      <Lane
        zone={open === 0 ? 'done' : 'needs'}
        id="lane-open"
        head={
          open === 0 ? (
            <Glyph kind="ok" size={40} />
          ) : (
            <LaneCount
              value={open}
              className={review.atRisk.length > 0 ? 'text-fail-fg' : 'text-warn-fg'}
            />
          )
        }
        title="To take into next week"
        summary="As things stand right now, whatever week is shown"
      >
        <div className={PAIR}>
          <section aria-labelledby="list-risk" className="min-w-0">
            <h3 id="list-risk" className="mb-2 px-1 text-sm font-semibold">
              At risk <span className="font-normal text-muted">{review.atRisk.length}</span>
            </h3>
            <NeedList
              needs={review.atRisk}
              now={now}
              empty="Nothing is unpushed, uncommitted for long, failing or leaking."
            />
          </section>
          <section aria-labelledby="list-stale" className="min-w-0">
            <h3 id="list-stale" className="mb-2 px-1 text-sm font-semibold">
              Stale <span className="font-normal text-muted">{review.stale.length}</span>
            </h3>
            <NeedList
              needs={review.stale}
              now={now}
              empty="Nothing has waited on you for more than a week."
            />
          </section>
        </div>
      </Lane>
    </div>
  );
}

/**
 * One week looked back on: what was finished, what was worked on, how the
 * week sits beside the user's own recent ones, and what to take into the
 * next. It compares the user with nobody and counts no days in a row.
 */
export function ReviewPage() {
  const [params] = useSearchParams();
  const asked = Number(params.get('back') ?? 0);
  const back = Number.isInteger(asked) ? Math.min(REVIEW_WEEKS_BACK, Math.max(0, asked)) : 0;
  const review = useReview(back);
  const now = useNow();
  const data = review.data;
  return (
    <>
      <header className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-[-0.01em]">Weekly review</h1>
          <p className="text-sm text-muted">
            {weekName(back)}
            {data !== undefined && `, ${rangeWords(data.week, data.ends)}`}
          </p>
        </div>
        <Weeks weeksBack={back} />
      </header>
      {data === undefined ? (
        review.isError ? (
          <p className="py-12 text-muted">
            repo-pulse is not answering. This page fills in by itself when it is back.
          </p>
        ) : (
          <Skeleton />
        )
      ) : (
        <Body review={data} now={now} />
      )}
    </>
  );
}
