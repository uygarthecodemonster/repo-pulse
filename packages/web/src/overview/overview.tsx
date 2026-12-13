import { useSearchParams } from 'react-router';
import { useLink } from '../lib/live';
import { useNow } from '../lib/now';
import { useOverview, useStats, useStatus } from '../lib/queries';
import { DoneLane } from './done-lane';
import { Fleet } from './fleet';
import { Headline } from './headline';
import { MovingLane } from './moving-lane';
import { useNeedKeys } from './need-keys';
import { NeedsLane } from './needs-lane';
import { River } from './river';

const LANES =
  'grid grid-cols-[minmax(0,1.36fr)_minmax(0,1fr)_minmax(0,1fr)] grid-rows-[auto_1fr] items-start gap-4 max-md:grid-cols-2 max-md:grid-rows-none max-sm:grid-cols-1 max-sm:gap-3';

/** The shape of the page before its first data: the three zones, empty. Shown once, never for a refresh. */
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the overview">
      <div className="mb-4 h-16" />
      <div className={LANES}>
        <div className="h-96 rounded-xl bg-zone-needs max-md:col-span-2 max-sm:col-span-1" />
        <div className="h-72 rounded-xl bg-zone-moving" />
        <div className="h-72 rounded-xl bg-zone-done" />
      </div>
    </div>
  );
}

/** A plain statement of why the page has nothing to show, and what will change that. */
function Notice({ title, children }: { title: string; children: string }) {
  return (
    <div className="grid max-w-[60ch] gap-1 py-12">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-muted">{children}</p>
    </div>
  );
}

/**
 * The main page: what needs the user, what is moving and what is done, each
 * in its own zone, all at once. A repository's tile filters the page to it;
 * the filter is in the address, so it survives a reload.
 */
export function OverviewPage() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('repo');
  const everything = useOverview(null);
  const filtered = useOverview(filter);
  const stats = useStats().data;
  const status = useStatus().data;
  const link = useLink();
  const now = useNow();

  const all = everything.data;
  const shown = filter === null ? all : filtered.data;
  const needs = shown?.needs ?? [];
  const setFilter = (repo: string | null) => {
    setParams(repo === null ? {} : { repo }, { replace: true });
  };

  const selected = useNeedKeys(needs, (event) => {
    if (event.key !== 'Escape' || filter === null) return false;
    setFilter(null);
    return true;
  });

  if (all === undefined || shown === undefined) {
    if (everything.isError || link === 'lost') {
      return (
        <Notice title="repo-pulse is not answering">
          The page could not read from the local server. Start it with &quot;repo-pulse start&quot;;
          this page fills in by itself when it is back.
        </Notice>
      );
    }
    return <Skeleton />;
  }

  if (all.fleet.length === 0) {
    return (
      <Notice title="No repositories yet">
        {status?.problem ??
          (status?.lastSyncAt == null
            ? 'The first sync is running. Repositories appear here as they are read, usually within a minute.'
            : 'The last sync found no repositories on GitHub and no clones in the folders that are scanned. The folders are listed under Settings.')}
      </Notice>
    );
  }

  return (
    <>
      <section aria-label="Summary" className="mb-4">
        <Headline
          overview={shown}
          filter={filter}
          now={now}
          onClear={() => {
            setFilter(null);
          }}
        />
        <Fleet
          tiles={all.fleet}
          needs={all.needs}
          moving={all.moving}
          selected={filter}
          onSelect={setFilter}
        />
      </section>
      <div className={LANES}>
        {/* A lane starts afresh with the filter, so that what the filter brings in is not marked as new. */}
        <NeedsLane
          key={`needs:${filter ?? ''}`}
          needs={needs}
          selected={selected}
          hidden={shown.hidden}
          aside={shown.aside}
          filtered={filter !== null}
          checkedAt={status?.lastSyncAt ?? null}
          now={now}
          className="row-span-2 max-md:col-span-2 max-md:row-span-1 max-sm:col-span-1"
        />
        <MovingLane key={`moving:${filter ?? ''}`} moving={shown.moving} now={now} />
        <DoneLane
          key={`done:${filter ?? ''}`}
          done={shown.done}
          week={shown.week}
          filtered={filter !== null}
          now={now}
        />
        {stats !== undefined && (
          <River river={stats.river} filter={filter} className="col-span-2 max-sm:col-span-1" />
        )}
      </div>
    </>
  );
}
