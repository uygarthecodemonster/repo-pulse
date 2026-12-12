import { useStats, useStatus } from '../lib/queries';
import {
  ActiveWeeksChart,
  CycleTimeChart,
  HoursChart,
  LanguagesChart,
  LinesChart,
  RepoWeeksChart,
  ReviewChart,
  StarsChart,
} from './charts';
import { Heatmap } from './heatmap';

const GRID = 'grid grid-cols-3 gap-4 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3';

/** The shape of the page before its first numbers: the same boxes, at the same heights. */
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the statistics" className="grid gap-4">
      <div className="h-[236px] rounded-xl bg-surface" />
      <div className={GRID}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="h-[268px] rounded-xl bg-surface" />
        ))}
      </div>
    </div>
  );
}

/**
 * The user's own work in numbers. Each chart sits under the question it
 * answers, with the answer in a sentence and the same numbers as a table.
 * It compares the user with nobody, and counts nothing they could lose.
 */
export function StatsPage() {
  const stats = useStats();
  const status = useStatus().data;
  const data = stats.data;

  return (
    <>
      <header className="mb-3">
        <h1 className="text-xl font-semibold tracking-[-0.01em]">Statistics</h1>
        <p className="text-sm text-muted">
          Your own commits, pull requests and reviews, from what has been read so far.
        </p>
      </header>
      {data === undefined ? (
        stats.isError ? (
          <p className="py-12 text-muted">
            repo-pulse is not answering. This page fills in by itself when it is back.
          </p>
        ) : (
          <Skeleton />
        )
      ) : data.heatmap.total === 0 ? (
        <p className="py-12 text-muted">
          {status?.lastSyncAt == null
            ? 'The first sync is running. The year of commits takes a minute or two to read; the charts appear when it is done.'
            : 'No commit of yours was found in the last year, on GitHub or in the clones on this machine.'}
        </p>
      ) : (
        <div className="grid gap-4 max-sm:gap-3">
          <Heatmap heatmap={data.heatmap} />
          <div className={GRID}>
            <RepoWeeksChart weekly={data.weekly} />
            <LinesChart lines={data.lines} />
            <ActiveWeeksChart stats={data} />
            <HoursChart hours={data.hours} />
            <LanguagesChart languages={data.languages} />
            <CycleTimeChart cycleTime={data.cycleTime} />
            <ReviewChart review={data.reviewTurnaround} />
            <StarsChart stars={data.stars} />
          </div>
        </div>
      )}
    </>
  );
}
