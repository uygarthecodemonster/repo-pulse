import type { Agents, AgentSession, AgentState } from '@repo-pulse/shared';
import type { GlyphKind } from '../ui/glyph';

/*
 * What the Agents view says and where it draws things, apart from the
 * drawing: plain functions of the data, so they can be tested without a
 * page.
 */

/** The glyph and the word of each state. The word is always shown next to the glyph. */
export const STATE: Record<AgentState, { glyph: GlyphKind; word: string; meaning: string }> = {
  waiting: {
    glyph: 'wait',
    word: 'Waiting for you',
    meaning: 'It stopped to ask for a permission or an answer, and does nothing until it has one.',
  },
  working: { glyph: 'run', word: 'Working', meaning: 'It did something in the last few minutes.' },
  done: { glyph: 'ok', word: 'Done', meaning: 'It finished what it was asked.' },
  failed: {
    glyph: 'fail',
    word: 'Failed',
    meaning: 'Its last request to the model failed, and nothing came after.',
  },
  unknown: {
    glyph: 'none',
    word: 'Unknown',
    meaning:
      'It went quiet in the middle of its work. It may be waiting for a permission, running something long, or gone: the transcript alone cannot tell which.',
  },
};

/** How long something was active: "under a minute", "46 min", "1 h 56 min". */
export function activeWords(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${String(minutes)} min`;
  const rest = minutes % 60;
  return `${String(Math.floor(minutes / 60))} h${rest === 0 ? '' : ` ${String(rest)} min`}`;
}

/** Hours with at most one decimal: "0.4", "16.9", "120". */
export function hoursWords(hours: number): string {
  return hours >= 100 ? String(Math.round(hours)) : String(Math.round(hours * 10) / 10);
}

/** A count of tokens, short: "950", "48k", "1.2M". */
export function tokenWords(count: number): string {
  if (count < 1000) return String(count);
  if (count < 999_500) return `${String(Math.round(count / 1000))}k`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export interface SessionGroups {
  waiting: AgentSession[];
  working: AgentSession[];
  /** Everything else, the latest first. */
  rest: AgentSession[];
}

/** The sessions by where they are shown. The server already orders them. */
export function groupSessions(sessions: readonly AgentSession[]): SessionGroups {
  return {
    waiting: sessions.filter((session) => session.state === 'waiting'),
    working: sessions.filter((session) => session.state === 'working'),
    rest: sessions.filter((session) => session.state !== 'waiting' && session.state !== 'working'),
  };
}

/** What a list of sessions that are not live is made of: "12 done, 1 failed, 1 unknown". */
export function restSummary(rest: readonly AgentSession[]): string {
  if (rest.length === 0) return 'None in the last seven days';
  const count = (state: AgentState) => rest.filter((session) => session.state === state).length;
  return (['done', 'failed', 'unknown'] as const)
    .filter((state) => count(state) > 0)
    .map((state) => `${String(count(state))} ${STATE[state].word.toLowerCase()}`)
    .join(', ');
}

export interface TimelineBar {
  /** Where it starts and how wide it is, in percent of the row. */
  left: number;
  width: number;
  from: string;
  to: string;
}

export interface TimelineDay {
  /** Where the day starts, in percent of the row. */
  left: number;
  /** The short name of the weekday. */
  label: string;
}

export interface TimelineLayout {
  rows: {
    repo: string | null;
    name: string;
    hours: number;
    sessions: number;
    bars: TimelineBar[];
  }[];
  days: TimelineDay[];
  hours: number;
}

const WEEKDAY = new Intl.DateTimeFormat('en', { weekday: 'short' });

/** Where each stretch of work lies on a line from the start of the timeline to its end. */
export function timelineLayout(timeline: Agents['timeline']): TimelineLayout {
  const [from, to] = [Date.parse(timeline.from), Date.parse(timeline.to)];
  const length = Math.max(1, to - from);
  const percent = (time: number) => ((time - from) / length) * 100;

  const days: TimelineDay[] = [];
  const day = new Date(from);
  day.setHours(24, 0, 0, 0);
  for (; day.getTime() < to; day.setDate(day.getDate() + 1)) {
    days.push({ left: percent(day.getTime()), label: WEEKDAY.format(day) });
  }

  return {
    rows: timeline.rows.map((row) => ({
      repo: row.repo,
      name: row.name,
      hours: row.hours,
      sessions: row.sessions,
      bars: row.spans.map((span) => {
        const left = percent(Date.parse(span.from));
        return { left, width: percent(Date.parse(span.to)) - left, from: span.from, to: span.to };
      }),
    })),
    days,
    hours: Math.round(timeline.rows.reduce((sum, row) => sum + row.hours, 0) * 10) / 10,
  };
}

const TIME = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** A stretch of work in words: "Tue 14:05 to 15:10, 1 h 5 min". */
export function barWords(bar: Pick<TimelineBar, 'from' | 'to'>): string {
  const [from, to] = [new Date(bar.from), new Date(bar.to)];
  return `${TIME.format(from)} to ${CLOCK.format(to)}, ${activeWords(to.getTime() - from.getTime())}`;
}

export interface CommitSplit {
  agent: number;
  other: number;
  /** The share that was likely an agent's, in percent, or null when there was no commit. */
  percent: number | null;
}

/** How many of the user's commits were likely made by an agent, over all the weeks. */
export function commitSplit(weeks: Agents['weeks']): CommitSplit {
  const agent = weeks.reduce((sum, week) => sum + week.agentCommits, 0);
  const other = weeks.reduce((sum, week) => sum + week.otherCommits, 0);
  return {
    agent,
    other,
    percent: agent + other === 0 ? null : Math.round((agent / (agent + other)) * 100),
  };
}

/** True when there is nothing at all to show: no session lately and no hour in any week. */
export function isEmpty(agents: Agents): boolean {
  return agents.sessions.length === 0 && agents.weeks.every((week) => week.hours === 0);
}
