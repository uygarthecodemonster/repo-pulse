import type { FleetState, FleetTile, MovingItem, NeedItem } from '@repo-pulse/shared';
import { Pause } from 'lucide-react';
import { dayWords } from '../lib/aside';
import { cn } from '../lib/cn';
import { plural } from '../lib/time';
import { Disc } from '../ui/disc';
import { Glyph } from '../ui/glyph';
import { Icon, MOVING_ICON } from '../ui/icons';
import { isLive } from './moving-lane';

type TileWords = Pick<FleetTile, 'name' | 'state' | 'needs'> &
  Partial<Pick<FleetTile, 'agents' | 'aside'>>;

/** How many of Conductor's agents are live there, in words, or nothing when none is. */
const agentWords = ({ agents = 0 }: TileWords) =>
  agents > 0 ? `, ${plural(agents, 'agent')} at work` : '';

/**
 * What a tile says after what is written on it: its state in words. A tile
 * with several things shows their count, and the words carry on from it.
 */
export function tileWords(tile: TileWords): string {
  if (tile.needs < 2) return `, ${stateWords(tile)}${agentWords(tile)}`;
  const state = tile.state === 'later' ? 'things can wait' : `things need you ${tile.state}`;
  return `${state}${agentWords(tile)}`;
}

/** A tile's whole name, as a screen reader says it: what is written on it, then its state in words. */
export function tileLabel(tile: TileWords): string {
  return `${tile.name}${tile.needs > 1 ? ` ${tile.needs} ` : ''}${tileWords(tile)}`;
}

/** A tile's state in words: for a project set aside, until when. */
function stateWords({ state, aside }: TileWords): string {
  const until = aside?.until;
  return state === 'aside' && until !== undefined
    ? `set aside until ${dayWords(until)}`
    : STATE_WORD[state];
}

/** What a tile's colour means, in words, for a screen reader and the hover text. */
export const STATE_WORD: Record<FleetState, string> = {
  now: 'needs you now',
  soon: 'needs you soon',
  later: 'can wait',
  moving: 'moving',
  quiet: 'nothing to do',
  asleep: 'quiet for a month',
  aside: 'set aside',
};

const TILE: Record<FleetState, string> = {
  now: 'bg-fail-bg font-semibold text-fail-fg shadow-[inset_0_0_0_1.5px_var(--st-fail)]',
  soon: 'bg-warn-bg font-semibold text-warn-fg shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--st-warn)_55%,transparent)]',
  moving:
    'bg-run-bg font-semibold text-run-fg shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--st-run)_55%,transparent)]',
  later: 'text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]',
  quiet: 'text-muted shadow-[inset_0_0_0_1px_var(--border-subtle)]',
  asleep: 'text-muted shadow-[inset_0_0_0_1px_var(--border-subtle)]',
  // Dimmed, and drawn with a broken edge, so it reads as put away rather than as quiet.
  aside: 'border border-dashed border-line text-muted',
};

export interface FleetProps {
  tiles: readonly FleetTile[];
  /** Everything that needs the user and everything moving, unfiltered: a tile shows the kind of its top item. */
  needs: readonly NeedItem[];
  moving: readonly MovingItem[];
  /** The repository the page is filtered to. */
  selected: string | null;
  onSelect: (repo: string | null) => void;
}

/**
 * One small tile per repository, most urgent first, coloured by the worst
 * thing in it. It shows where the trouble is before anything is read, and a
 * tile filters the page to its repository.
 */
export function Fleet({ tiles, needs, moving, selected, onSelect }: FleetProps) {
  if (tiles.length === 0) return null;
  return (
    <ul
      aria-label="Repositories, most urgent first"
      className="mt-3 grid grid-cols-8 gap-1.5 max-md:grid-cols-4 max-sm:flex max-sm:flex-wrap"
    >
      {tiles.map((tile) => {
        const top = needs.find((need) => need.repo === tile.repo);
        const flight = moving.filter((item) => item.repo === tile.repo);
        const live = flight.some(isLive);
        const lit = tile.state === 'now' || tile.state === 'soon' || tile.state === 'moving';
        const pressed = selected === tile.repo;
        return (
          // On a phone only the tiles that are lit are shown, and the one the page is filtered to.
          <li key={tile.repo} className={cn('min-w-0', !lit && !pressed && 'max-sm:hidden')}>
            <button
              type="button"
              aria-pressed={pressed}
              title={`${tile.repo}: ${stateWords(tile)}${agentWords(tile)}${tile.aside === null ? '' : `. ${tile.aside.reason}`}`}
              className={cn(
                'flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-sm transition-shadow duration-100',
                'hover:shadow-[inset_0_0_0_1px_var(--border-strong)] aria-pressed:shadow-[inset_0_0_0_2px_var(--fg)]',
                TILE[tile.state],
              )}
              onClick={() => {
                onSelect(pressed ? null : tile.repo);
              }}
            >
              {top !== undefined ? (
                <Disc urgency={top.urgency} kind={top.kind} size="sm" />
              ) : tile.state === 'aside' ? (
                <Icon icon={Pause} size={14} />
              ) : live ? (
                <Glyph kind="run" />
              ) : flight[0] !== undefined ? (
                <Icon icon={MOVING_ICON[flight[0].kind]} size={14} />
              ) : (
                <Glyph
                  kind={tile.state === 'asleep' ? 'none' : 'ok'}
                  size={14}
                  className="opacity-80"
                />
              )}
              <span className="flex-1 truncate">{tile.name}</span>
              {tile.needs > 1 && (
                <>
                  {' '}
                  <span className="flex-none text-xs font-bold">{tile.needs}</span>{' '}
                </>
              )}
              {/* The button is named by what is written on it, so the words for its colour are part of it. */}
              <span className="sr-only">{tileWords(tile)}</span>
              {top !== undefined && live && <Glyph kind="run" size={12} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
