import type { MovingItem } from '@repo-pulse/shared';
import { Link } from 'react-router';
import { useArrivals } from '../lib/arrivals';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { Glyph } from '../ui/glyph';
import { Icon, MOVING_ICON } from '../ui/icons';
import { shortName } from './logic';
import { Age } from '../ui/age';
import { Lane, LaneCount } from './parts';

/** Work that is running right now. Only this turns: a team Conductor holds does not. */
export const isLive = (item: MovingItem) =>
  item.kind === 'mission-running' || item.kind === 'ci-running' || item.kind === 'agent-working';

/** What the count is made of: what runs by itself, what is with other people, what is the user's own. */
export function movingSummary(moving: readonly MovingItem[]): string {
  if (moving.length === 0) return 'Nothing in flight';
  const count = (...kinds: MovingItem['kind'][]) =>
    moving.filter((item) => kinds.includes(item.kind)).length;
  const missions = count('mission-running', 'mission-held');
  const agents = count('agent-working');
  const runs = count('ci-running');
  const others = count('in-review', 'ready-to-merge');
  const own = count('draft', 'branch');
  return [
    missions > 0 && plural(missions, 'mission'),
    agents > 0 && plural(agents, 'agent'),
    runs > 0 && plural(runs, 'CI run'),
    others > 0 && `${others} with other people`,
    own > 0 && `${own} of your own`,
  ]
    .filter((part) => part !== false)
    .join(', ');
}

function Row({ item, fresh, now }: { item: MovingItem; fresh: boolean; now: Date }) {
  const live = isLive(item);
  // A team's row draws no bar: its line already says how far along it is in words,
  // and a bar would take width from its name and from those words.
  const percent =
    item.progress === null || item.team !== null ? null : Math.round(item.progress * 100);
  return (
    // Its padding keeps a row whose words wrap off the tile's edges; a one-line row stays 46 high.
    <li
      className={cn(
        'flex min-h-[46px] items-center gap-3 rounded-lg bg-surface px-3 py-1',
        fresh && 'fresh',
      )}
    >
      <span
        className={cn(
          'grid size-7 flex-none place-items-center rounded-full',
          live
            ? 'bg-run-bg'
            : 'text-run-fg shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--st-run)_60%,transparent)]',
        )}
      >
        {live ? <Glyph kind="run" /> : <Icon icon={MOVING_ICON[item.kind]} size={15} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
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
        {/* The second line wraps rather than cuts: a team's words say how far along it is,
            and they are read in full. "Show team" ends the line when it fits, else goes under it,
            so it takes no width from the words. */}
        <div className="flex flex-wrap items-baseline gap-x-3">
          <p className="min-w-0 text-sm break-words text-muted">
            <span className="mr-1 text-fg">
              <span className="mono">{shortName(item.repo)}</span>
            </span>{' '}
            {item.detail}
          </p>
          {item.team !== null && (
            // Inside repo-pulse: the team's place on the Agents page.
            <Link
              to={item.team}
              aria-label={`Show team of ${item.title}`}
              className="text-sm whitespace-nowrap text-muted hover:text-fg hover:underline"
            >
              Show team
            </Link>
          )}
        </div>
      </div>
      <span className="flex flex-none items-center gap-3">
        {percent !== null && (
          <span
            role="img"
            aria-label={`About ${percent} percent done`}
            className="block h-1.5 w-16 overflow-hidden rounded-full bg-run/20"
          >
            {/* The bar of a running job: its length is how far along it is. */}
            <span
              className="block h-full origin-left rounded-full bg-run"
              style={{ width: `${percent}%` }}
            />
          </span>
        )}
        <Age at={item.since} now={now} className="min-w-[30px] text-right" />
      </span>
    </li>
  );
}

export interface MovingLaneProps {
  moving: readonly MovingItem[];
  now: Date;
}

/** The second zone: work in flight first, then what waits on other people. None of it is the user's problem. */
export function MovingLane({ moving, now }: MovingLaneProps) {
  const arrived = useArrivals(moving.map((item) => item.id));
  return (
    <Lane
      zone="moving"
      id="lane-moving"
      head={<LaneCount value={moving.length} className="text-run-fg" />}
      title="Moving"
      summary={movingSummary(moving)}
    >
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {moving.map((item) => (
          <Row key={item.id} item={item} fresh={arrived.has(item.id)} now={now} />
        ))}
      </ul>
    </Lane>
  );
}
