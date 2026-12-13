import type { NeedItem, Overview, Stats, WeekDay } from '@repo-pulse/shared';
import { plural } from '../lib/time';

/* ---- The sentence: the three counts, as words ---- */

export interface Sentence {
  /** What needs the user. `now` is red, `soon` amber, `clear` the colour of done. */
  needs: { text: string; tone: 'now' | 'soon' | 'clear' };
  /** Null when nothing is moving: a zero is not worth a sentence. */
  moving: string | null;
  done: string | null;
}

export function sentence({
  needs,
  moving,
  done,
}: Pick<Overview, 'needs' | 'moving' | 'done'>): Sentence {
  const now = needs.filter((need) => need.urgency === 'now').length;
  return {
    needs:
      now > 0
        ? { text: `${plural(now, 'thing')} can't wait.`, tone: 'now' }
        : needs.length > 0
          ? { text: `${plural(needs.length, 'thing needs', 'things need')} you.`, tone: 'soon' }
          : { text: 'Nothing needs you.', tone: 'clear' },
    moving:
      moving.length === 0
        ? null
        : moving.length === 1
          ? '1 is moving.'
          : `${moving.length} are moving.`,
    done: done.length === 0 ? null : `${done.length} done this week.`,
  };
}

/** What a count of needs is made of: "2 now, 8 soon, 2 can wait". */
export function needsBreakdown(needs: readonly NeedItem[]): string {
  const count = (urgency: NeedItem['urgency']) =>
    needs.filter((need) => need.urgency === urgency).length;
  return [
    [count('now'), 'now'],
    [count('soon'), 'soon'],
    [count('later'), 'can wait'],
  ]
    .filter(([n]) => n !== 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(', ');
}

/**
 * The part of a repository's id that is shown: its name, without the owner
 * or the folder. A clone with no repository on GitHub is known by its
 * folder, which on Windows is written with backslashes.
 */
export function shortName(repo: string): string {
  return repo.split(/[\\/]/).pop() ?? repo;
}

/** A day on the user's calendar, as `YYYY-MM-DD`. */
export function localDay(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/* ---- The bricks: one brick per thing done, stacked by day ---- */

/**
 * A merge is solid, a mission of Conductor's a diamond, a review an
 * outline, a cleared problem or a release round, a commit pale. A release
 * goes with what was cleared, as the weekly review counts it, so the key
 * under the bricks and the review's own words never give two numbers.
 */
export type BrickKind = 'merged' | 'mission' | 'review' | 'cleared' | 'commit';

export interface BrickDay {
  day: string;
  label: string;
  today: boolean;
  /** Later this week: nothing is drawn, and nothing is missing. */
  future: boolean;
  /** From the bottom up: what was finished first, then the commits. */
  bricks: BrickKind[];
  /** Commits that did not fit in the stack. */
  more: number;
}

export const BRICKS_PER_ROW = 4;
/** A stack is at most this many bricks, so that one very busy day does not push the page down. */
export const MAX_BRICKS = 40;
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function brickDays(week: readonly WeekDay[], today: string): BrickDay[] {
  return week.map((day, index) => {
    const finished: BrickKind[] = [
      ...Array<BrickKind>(day.merged).fill('merged'),
      ...Array<BrickKind>(day.mission).fill('mission'),
      ...Array<BrickKind>(day.reviewed).fill('review'),
      ...Array<BrickKind>(day.resolved + day.closed + day.released).fill('cleared'),
    ];
    const room = Math.max(0, MAX_BRICKS - finished.length);
    const commits = Math.min(day.commits, room);
    return {
      day: day.day,
      label: DAY_LABELS[index] ?? '',
      today: day.day === today,
      future: day.day > today,
      bricks: [...finished, ...Array<BrickKind>(commits).fill('commit')].slice(0, MAX_BRICKS),
      more: day.commits - commits,
    };
  });
}

export interface WeekTotals {
  /** Pull requests merged: a release is not one. */
  merged: number;
  missions: number;
  reviews: number;
  /** Problems cleared and issues closed. */
  cleared: number;
  /** Releases published, drawn round with what was cleared. */
  released: number;
  commits: number;
}

export function weekTotals(week: readonly WeekDay[]): WeekTotals {
  const sum = (pick: (day: WeekDay) => number) => week.reduce((total, day) => total + pick(day), 0);
  return {
    merged: sum((day) => day.merged),
    missions: sum((day) => day.mission),
    reviews: sum((day) => day.reviewed),
    cleared: sum((day) => day.resolved + day.closed),
    released: sum((day) => day.released),
    commits: sum((day) => day.commits),
  };
}

/* ---- The river: twelve weeks of commits, one band per repository ---- */

export interface RiverBand {
  repo: string;
  /** The name in the key and the hover text. */
  name: string;
  /** From 0, the busiest and darkest, outwards; `rest` for everything that is not the one filtered. */
  shade: number | 'rest';
  path: string;
}

export interface RiverLayout {
  width: number;
  height: number;
  bands: RiverBand[];
  /** One dot per merged pull request, stacked up from the bottom on its day. */
  merges: { x: number; y: number }[];
  /**
   * A line at each Monday; every third one says how long ago it was. A label
   * is `crowded` when it stands close before the one at the right edge: on a
   * narrow screen there is room for one of the two.
   */
  weeks: { x: number; label: string | null; crowded: boolean }[];
  commits: number;
  mergeCount: number;
  /** The bands that are named beside the picture: the busiest three, or the one filtered. */
  key: { name: string; shade: number }[];
  /** True when the picture is one repository against everything else. */
  filtered: boolean;
}

const sumOf = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** How many merge dots are stacked on one day before the rest share the top place. */
export const MOST_STACKED = 4;
/** From this share of the width on, a label is set against the right edge. */
export const RIGHT_EDGE = 0.85;

/** Evens out single days, so the bands read as a flow and not as spikes. */
function smooth(values: readonly number[]): number[] {
  return values.map(
    (value, index) =>
      0.25 * (values[index - 1] ?? value) + 0.5 * value + 0.25 * (values[index + 1] ?? value),
  );
}

/** One edge of a band as a curve through its points; `back` draws it right to left. */
function edge(points: readonly (readonly [number, number])[], back: boolean): string {
  const ordered = back ? [...points].reverse() : points;
  return ordered
    .map(([x, y], index) => {
      const before = ordered[index - 1];
      if (before === undefined) return `${back ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      const middle = ((before[0] + x) / 2).toFixed(1);
      return `C${middle} ${before[1].toFixed(1)} ${middle} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('');
}

/**
 * Lays the river out. The busiest repository runs down the middle and the
 * others stack outwards, so the picture has a centre. With a filter, that
 * repository is drawn against everything else.
 */
export function riverLayout(river: Stats['river'], filter: string | null = null): RiverLayout {
  const width = 800;
  const height = 104;
  const middle = 44;
  const days = river.days.length;
  const zeros = () => river.days.map(() => 0);

  const named = river.bands
    .filter((band) => band.repo !== '')
    .map((band) => ({ ...band, total: sumOf(band.counts) }))
    .sort((a, b) => b.total - a.total);
  const others = river.bands.find((band) => band.repo === '');
  const mine = filter === null ? undefined : named.find((band) => band.repo === filter);

  let layers: { repo: string; name: string; shade: number | 'rest'; counts: readonly number[] }[];
  if (mine !== undefined) {
    const rest = zeros();
    for (const band of river.bands) {
      if (band.repo !== mine.repo)
        band.counts.forEach((count, index) => (rest[index] = (rest[index] ?? 0) + count));
    }
    layers = [
      { repo: mine.repo, name: shortName(mine.repo), shade: 0, counts: mine.counts },
      { repo: '', name: 'Everything else', shade: 'rest', counts: rest },
    ];
  } else {
    // Rank 0 in the middle, odd ranks below it, even ranks above it.
    const ranked = named.map((band, rank) => ({
      repo: band.repo,
      name: shortName(band.repo),
      shade: rank,
      counts: band.counts,
    }));
    const above = ranked.filter((_, rank) => rank > 0 && rank % 2 === 0).reverse();
    const below = ranked.filter((_, rank) => rank % 2 === 1);
    layers = [...above, ...ranked.slice(0, 1), ...below];
    if (others !== undefined) {
      layers.push({
        repo: '',
        name: 'Everything else',
        shade: ranked.length,
        counts: others.counts,
      });
    }
  }

  const values = layers.map((layer) => smooth(layer.counts));
  const totals = river.days.map((_, index) => sumOf(values.map((layer) => layer[index] ?? 0)));
  const scale = (middle * 2 - 12) / Math.max(1, ...totals);
  const x = (index: number) => (days <= 1 ? 0 : (index / (days - 1)) * width);

  let top = totals.map((total) => middle - (total * scale) / 2);
  const bands = layers.map((layer, position): RiverBand => {
    const upper = top.map((y, index) => [x(index), y] as const);
    top = top.map((y, index) => y + (values[position]?.[index] ?? 0) * scale);
    const lower = top.map((y, index) => [x(index), y] as const);
    return {
      repo: layer.repo,
      name: layer.name,
      shade: layer.shade,
      path: `${edge(upper, false)}${edge(lower, true)}Z`,
    };
  });

  const dayIndex = new Map(river.days.map((day, index) => [day, index]));
  const stacked = new Map<number, number>();
  const merges = river.merges
    .filter((merge) => filter === null || merge.repo === filter)
    .flatMap((merge) => {
      const index = dayIndex.get(merge.day);
      if (index === undefined) return [];
      const level = stacked.get(index) ?? 0;
      stacked.set(index, level + 1);
      // The dots stay under the river, which is the picture. On a day with more merges than
      // fit there, the further ones share the top place.
      return [{ x: x(index), y: height - 20 - Math.min(level, MOST_STACKED - 1) * 7 }];
    });

  const weekCount = Math.ceil(days / 7);
  const weeks = Array.from({ length: weekCount }, (_, week) => {
    const ago = weekCount - 1 - week;
    const labelled = ago % 3 === 0;
    const at = x(week * 7) / width;
    return {
      x: x(week * 7),
      label: !labelled ? null : ago === 0 ? 'This week' : `${ago} weeks ago`,
      crowded: labelled && at > 0.6 && at <= RIGHT_EDGE,
    };
  });

  return {
    width,
    height,
    bands,
    merges,
    weeks,
    commits: mine === undefined ? sumOf(river.bands.map((band) => sumOf(band.counts))) : mine.total,
    mergeCount: merges.length,
    key:
      mine !== undefined
        ? [{ name: shortName(mine.repo), shade: 0 }]
        : named.slice(0, 3).map((band, rank) => ({ name: shortName(band.repo), shade: rank })),
    filtered: mine !== undefined,
  };
}
