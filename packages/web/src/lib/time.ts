const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type Unit = [size: number, short: string, long: string];
const UNITS: Unit[] = [
  [WEEK, 'w', 'week'],
  [DAY, 'd', 'day'],
  [HOUR, 'h', 'hour'],
  [MINUTE, 'm', 'minute'],
];

/** The largest unit that fits, and how many of it. Null for less than a minute. */
function largest(since: string, now: Date): { count: number; unit: Unit } | null {
  const elapsed = now.getTime() - Date.parse(since);
  // Weeks only from two of them on: "9d" says more than "1w".
  const unit = UNITS.find(([size]) => elapsed >= (size === WEEK ? 2 * WEEK : size));
  return unit === undefined ? null : { count: Math.floor(elapsed / unit[0]), unit };
}

/** How long ago, as short as it gets: "now", "4m", "3h", "9d", "5w". For the end of a row. */
export function age(since: string, now: Date): string {
  const found = largest(since, now);
  return found === null ? 'now' : `${found.count}${found.unit[1]}`;
}

/** How long ago, in words: "just now", "4 minutes ago", "9 days ago". For a sentence. */
export function ageWords(since: string, now: Date): string {
  const found = largest(since, now);
  if (found === null) return 'just now';
  return `${found.count} ${found.unit[2]}${found.count === 1 ? '' : 's'} ago`;
}

/** How long something has lasted, without "ago": "under a minute", "4 minutes", "9 days". */
export function forWords(since: string, now: Date): string {
  const found = largest(since, now);
  if (found === null) return 'under a minute';
  return `${found.count} ${found.unit[2]}${found.count === 1 ? '' : 's'}`;
}

const EXACT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The date and time in full, in the user's own format. For the hover text of an age. */
export function exact(at: string): string {
  return EXACT.format(new Date(at));
}

/** How long a job took: "45s", "6m 12s", "1h 4m". */
export function duration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < 60) return `${whole}s`;
  if (whole < 3600) return `${Math.floor(whole / 60)}m ${whole % 60}s`;
  return `${Math.floor(whole / 3600)}h ${Math.floor((whole % 3600) / 60)}m`;
}

/** A count with its noun: "1 commit", "3 commits". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : many}`;
}
