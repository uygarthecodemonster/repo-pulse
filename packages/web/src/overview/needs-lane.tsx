import type { HandledNeed, NeedItem, ProjectAside } from '@repo-pulse/shared';
import { AlarmClock, Ellipsis, EyeOff, Pause, Play, Undo2 } from 'lucide-react';
import { useRef, useState, type ReactNode, type Ref } from 'react';
import { runAction } from '../lib/actions';
import { askSetAside, asideWords } from '../lib/aside';
import { useArrivals } from '../lib/arrivals';
import { cn } from '../lib/cn';
import { snoozeChoices, useAsideActions, useNeedActions, useNeeds } from '../lib/queries';
import { ageWords, exact, plural } from '../lib/time';
import { Button, IconButton } from '../ui/button';
import { Disc, URGENCY_WORD } from '../ui/disc';
import { Glyph } from '../ui/glyph';
import { Kbd } from '../ui/kbd';
import { ACTION_ICON } from '../ui/icons';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../ui/menu';
import { needsBreakdown, shortName } from './logic';
import { ActionButton } from '../ui/action-button';
import { Age } from '../ui/age';
import { Lane, LaneCount } from './parts';

/** The colours of a need by its urgency, here and on the Agents view's card of a team's need. */
export const EDGE = {
  now: '[--edge:var(--st-fail)]',
  soon: '[--edge:var(--st-warn)]',
  later: '[--edge:var(--border-strong)]',
} as const;

export const TAG = {
  now: 'bg-fail text-surface',
  // Amber is too light to carry white text: the tag is dark amber on pale amber, with an amber edge.
  soon: 'bg-warn-bg text-warn-fg shadow-[inset_0_0_0_1px_var(--st-warn)]',
  later: 'text-muted shadow-[inset_0_0_0_1px_var(--border-strong)]',
} as const;

export const RISK = { now: 'text-fail-fg', soon: 'text-warn-fg', later: 'text-fg' } as const;

/** The button that opens a need's menu, wherever the need is on the page now, or null once it left. */
function moreButton(need: NeedItem): HTMLElement | null {
  const item = [...document.querySelectorAll('[data-need]')].find(
    (one) => one.getAttribute('data-need') === need.id,
  );
  const label = `More for ${need.title}`;
  return (
    [...(item?.querySelectorAll('button') ?? [])].find(
      (button) => button.getAttribute('aria-label') === label,
    ) ?? null
  );
}

/**
 * The other things to do with an item, and the ways to put it away: for a
 * while, until it changes, or with its whole project. Only setting the
 * project aside asks something first, the reason and for how long; each
 * can be undone.
 */
function MoreMenu({ need, asideOffered }: { need: NeedItem; asideOffered: boolean }) {
  const { snooze, dismiss } = useNeedActions();
  return (
    <Menu trigger={<IconButton icon={Ellipsis} label={`More for ${need.title}`} />}>
      {need.more.map((action) => (
        <MenuItem
          key={action.label}
          icon={ACTION_ICON[action.method]}
          onSelect={() => {
            runAction(action);
          }}
        >
          {action.label}
        </MenuItem>
      ))}
      {need.more.length > 0 && <MenuSeparator />}
      <MenuLabel>Snooze</MenuLabel>
      {snoozeChoices(new Date()).map((choice) => (
        <MenuItem
          key={choice.label}
          icon={AlarmClock}
          onSelect={() => void snooze(need, choice.until, choice.said)}
        >
          {choice.label}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={EyeOff} onSelect={() => void dismiss(need)}>
        Dismiss until it changes
      </MenuItem>
      {asideOffered && (
        <MenuItem
          icon={Pause}
          onSelect={() => {
            askSetAside(
              { repo: need.repo, name: shortName(need.repo) },
              // Set aside, the need leaves with its project, or moves between card and row
              // when a break keeps it: its menu's button is looked up again, else the lane.
              () => moreButton(need) ?? document.getElementById('lane-needs'),
            );
          }}
        >
          Set aside this project…
        </MenuItem>
      )}
    </Menu>
  );
}

interface ItemProps {
  need: NeedItem;
  selected: boolean;
  /** True when it came in while the page was open. */
  fresh: boolean;
  now: Date;
  /**
   * False when its project is set aside already, as one of the needs a
   * break keeps: setting it aside again would replace that break, and
   * Undo would then end it.
   */
  asideOffered: boolean;
}

/** What cannot wait: the problem with its evidence, what is at stake, and its next step, together. */
function Card({ need, selected, fresh, now, asideOffered }: ItemProps) {
  return (
    <li
      data-need={need.id}
      data-selected={selected}
      className={cn(
        'flex gap-3 rounded-lg bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--edge)] max-sm:p-3',
        'data-[selected=true]:shadow-[inset_0_0_0_1.5px_var(--edge),0_0_0_3px_color-mix(in_oklab,var(--edge)_22%,transparent)]',
        EDGE[need.urgency],
        fresh && 'fresh',
      )}
    >
      <Disc urgency={need.urgency} kind={need.kind} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex items-center gap-2 text-xs">
          <span className={cn('rounded-sm px-1.5 font-bold', TAG[need.urgency])}>
            {URGENCY_WORD[need.urgency]}
          </span>
          <span className="truncate">
            <span className="mono">{shortName(need.repo)}</span>
          </span>
          <Age at={need.since} now={now} />
        </p>
        <h3 className="text-md font-semibold">{need.title}</h3>
        <p className="mt-0.5 text-sm text-muted">{need.evidence}</p>
        <p className={cn('text-sm font-medium', RISK[need.urgency])}>{need.risk}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ActionButton action={need.primary} variant="primary" />
          {need.more.slice(0, 1).map((action) => (
            <ActionButton key={action.label} action={action} variant="quiet" />
          ))}
          <span className="ml-auto">
            <MoreMenu need={need} asideOffered={asideOffered} />
          </span>
        </div>
      </div>
    </li>
  );
}

/** One thing per row, with its action always in view. */
function Row({ need, selected, fresh, asideOffered }: ItemProps) {
  return (
    <li
      data-need={need.id}
      data-selected={selected}
      className={cn(
        'flex min-h-[52px] items-center gap-3 rounded-lg bg-surface px-3 py-2 data-[selected=true]:shadow-[inset_0_0_0_1.5px_var(--fg)] max-sm:gap-2',
        fresh && 'fresh',
      )}
    >
      <Disc urgency={need.urgency} kind={need.kind} />
      <div className="min-w-0 flex-1">
        <p className={cn('truncate', need.urgency !== 'later' && 'font-medium')}>{need.title}</p>
        <p className="truncate text-sm text-muted">
          <span className="mr-1 text-fg">
            <span className="mono">{shortName(need.repo)}</span>
          </span>{' '}
          {need.risk}
        </p>
      </div>
      <ActionButton action={need.primary} compact />
      <MoreMenu need={need} asideOffered={asideOffered} />
    </li>
  );
}

/** What was snoozed or dismissed, with the way to bring each back. */
function PutAway({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const hidden = useNeeds().data?.hidden ?? [];
  const { restore } = useNeedActions();
  const until = (entry: HandledNeed) =>
    entry.until === null ? 'Dismissed until it changes' : `Snoozed until ${exact(entry.until)}`;
  return (
    <div className="mt-2 px-1 text-sm text-muted">
      <Toggle open={open} onToggle={setOpen}>
        {plural(count, 'thing is', 'things are')} snoozed or dismissed
      </Toggle>
      {open && (
        <ul className="mt-2 grid gap-1">
          {hidden.map((entry) => (
            <li
              key={entry.need.id}
              className="flex items-center gap-3 rounded-lg bg-surface px-3 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-fg">{entry.need.title}</p>
                <p className="truncate">
                  <span className="mono">{shortName(entry.need.repo)}</span> {until(entry)}
                </p>
              </div>
              <Button icon={Undo2} onClick={() => void restore(entry.need.id)}>
                Bring back
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The projects set aside, each with why, until when, and the way to take it up again. */
function SetAside({ aside, laneId }: { aside: readonly ProjectAside[]; laneId: string }) {
  const [open, setOpen] = useState(false);
  const { resume } = useAsideActions();
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div className="mt-2 px-1 text-sm text-muted">
      <Toggle ref={toggle} open={open} onToggle={setOpen}>
        {plural(aside.length, 'project is', 'projects are')} set aside
      </Toggle>
      {open && (
        <ul className="mt-2 grid gap-1">
          {aside.map((entry) => (
            <li
              key={entry.repo}
              className="flex items-center gap-3 rounded-lg bg-surface px-3 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-fg">
                  <span className="mono">{entry.name}</span> {entry.reason}
                </p>
                <p className="truncate">
                  {asideWords(entry.until)}
                  {entry.endsOnActivity && ', or until you work on it'}
                </p>
              </div>
              <Button
                icon={Play}
                aria-label={`Resume project ${entry.name}`}
                onClick={() => {
                  // The button leaves with its project, and the list with the last one:
                  // the keyboard goes to what stays.
                  const stays = aside.length > 1 ? toggle.current : document.getElementById(laneId);
                  stays?.focus();
                  void resume({ repo: entry.repo, name: entry.name });
                }}
              >
                Resume project
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A line of the put-away area that opens to the list it counts. */
function Toggle({
  ref,
  open,
  onToggle,
  children,
}: {
  ref?: Ref<HTMLButtonElement>;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={open}
      className="cursor-pointer rounded-sm underline decoration-line-strong underline-offset-2 hover:text-fg"
      onClick={() => {
        onToggle(!open);
      }}
    >
      {children}
    </button>
  );
}

export interface NeedsLaneProps {
  needs: readonly NeedItem[];
  /** The id of the item the keyboard is on. */
  selected: string | null;
  /** How many things are snoozed or dismissed. */
  hidden: number;
  /** The projects set aside, listed under what is put away. */
  aside?: readonly ProjectAside[];
  /** True on a project's own page when that project is set aside. */
  projectAside?: boolean;
  /** True when the page is filtered to one repository. */
  filtered: boolean;
  /** When data was last fetched, for the all-clear line. */
  checkedAt: string | null;
  now: Date;
  className?: string;
}

/**
 * The first zone: what needs the user. What cannot wait gets a card; with
 * nothing that urgent, the first thing in the queue does. Everything else
 * is a row with its action.
 */
export function NeedsLane({
  needs,
  selected,
  hidden,
  aside = [],
  projectAside = false,
  filtered,
  checkedAt,
  now,
  className,
}: NeedsLaneProps) {
  const arrived = useArrivals(needs.map((need) => need.id));
  const offered = (repo: string) => !projectAside && !aside.some((entry) => entry.repo === repo);
  const putAway = (
    <>
      {hidden > 0 && <PutAway count={hidden} />}
      {aside.length > 0 && <SetAside aside={aside} laneId="lane-needs" />}
    </>
  );

  if (needs.length === 0) {
    return (
      <Lane
        zone="done"
        id="lane-needs"
        head={<Glyph kind="ok" size={40} />}
        title="Need you"
        summary={filtered ? 'Nothing is waiting on you here' : 'Nothing is waiting on you'}
        className={className}
      >
        <div className="grid gap-1 rounded-lg bg-surface p-6">
          <p className="text-lg font-semibold">All clear.</p>
          <p className="text-muted">
            No review is waiting, no branch is unpushed and no check is failing.
            {checkedAt !== null && ` Checked ${ageWords(checkedAt, now)}.`}
          </p>
        </div>
        {putAway}
      </Lane>
    );
  }

  const urgent = needs.filter((need) => need.urgency === 'now');
  const cards = urgent.length > 0 ? urgent : needs.slice(0, 1);
  const rows = needs.filter((need) => !cards.includes(need));
  return (
    <Lane
      zone="needs"
      id="lane-needs"
      head={
        <LaneCount
          value={needs.length}
          className={urgent.length > 0 ? 'text-fail-fg' : 'text-warn-fg'}
        />
      }
      title={needs.length === 1 ? 'Needs you' : 'Need you'}
      summary={needsBreakdown(needs)}
      aside={
        // The keys work with a keyboard, so the hint is shown where there is one.
        <p className="ml-auto flex items-center gap-1 self-start text-xs text-muted max-md:hidden">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          <span className="mr-2">move</span>
          <Kbd>Enter</Kbd>
          <span>act</span>
        </p>
      }
      className={className}
    >
      <ul className="mb-2 grid grid-cols-[minmax(0,1fr)] gap-2">
        {cards.map((need) => (
          <Card
            key={need.id}
            need={need}
            selected={need.id === selected}
            fresh={arrived.has(need.id)}
            now={now}
            asideOffered={offered(need.repo)}
          />
        ))}
      </ul>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {rows.map((need) => (
          <Row
            key={need.id}
            need={need}
            selected={need.id === selected}
            fresh={arrived.has(need.id)}
            now={now}
            asideOffered={offered(need.repo)}
          />
        ))}
      </ul>
      {putAway}
    </Lane>
  );
}
