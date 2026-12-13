import {
  compareUrgency,
  NEED_KINDS,
  OPEN_MISSION_STATES,
  type Agents,
  type AgentSession,
  type AgentsConductor,
  type Budget,
  type MissionBudgets,
  type Swarm,
  type SwarmAgent,
  type SwarmAgentLink,
  type SwarmAgentState,
  unclaimedSessions,
} from '@repo-pulse/shared';
import { ageWords, forWords, plural } from '../lib/time';
import type { GlyphKind } from '../ui/glyph';
import { activeWords } from './logic';

/*
 * What the Agents view says of Conductor's teams, apart from the drawing.
 * Numbers and times are put in words with a named locale, so they read the
 * same on every machine; times are on the user's own clock.
 */

/** repo-pulse speaks English, with a 24-hour clock. */
const LOCALE = 'en-GB';

/**
 * The glyph of each state of an agent in a team. Only an agent that waits
 * for the user, or whose failure does, is coloured; one that waits on its
 * team or is paused has the plain ring, like one nobody knows about.
 */
export const AGENT_GLYPH: Record<SwarmAgentState, GlyphKind> = {
  waiting: 'wait',
  working: 'run',
  done: 'ok',
  failed: 'fail',
  idle: 'none',
  unknown: 'none',
};

export interface TeamState {
  glyph: GlyphKind;
  word: string;
}

/**
 * A team's state as its head shows it. A held team, or every open one while
 * everything is on hold, is paused and does not turn; a stalled one does not
 * turn either, nor one Conductor said was running but is not live: it may
 * have stopped since. A team Conductor never described is what its
 * sessions are.
 */
export function teamState(swarm: Swarm, held: boolean): TeamState {
  const { state } = swarm;
  if (state !== null && held && OPEN_MISSION_STATES.includes(state))
    return { glyph: 'none', word: 'Paused' };
  switch (state) {
    case 'running':
      if (swarm.stalled) return { glyph: 'none', word: 'Stalled' };
      return { glyph: swarm.live ? 'run' : 'none', word: 'Running' };
    case 'held':
    case 'capped':
      return { glyph: 'none', word: 'Paused' };
    case 'review':
      return { glyph: 'none', word: 'Ready to review' };
    case 'completed':
      return { glyph: 'ok', word: 'Completed' };
    case 'failed':
      return { glyph: 'fail', word: 'Failed' };
    case 'stopped':
      return { glyph: 'none', word: 'Stopped' };
    case 'unknown':
      return { glyph: 'none', word: 'Unknown' };
    case null:
      return sessionsState(swarm);
  }
}

function sessionsState({ sessions, claimed }: Swarm): TeamState {
  if (!claimed && sessions.some((session) => session.state === 'waiting')) {
    return { glyph: 'wait', word: 'Waiting for you' };
  }
  if (sessions.some((session) => session.state === 'working')) {
    return { glyph: 'run', word: 'Working' };
  }
  if (sessions.length > 0 && sessions.every((session) => session.state === 'done')) {
    return { glyph: 'ok', word: 'Done' };
  }
  return { glyph: 'none', word: 'Unknown' };
}

/** How far along a team is: "3 of 7 agents done", else in steps, or null when Conductor did not say. */
export function doneWords(progress: Swarm['progress']): string | null {
  if (progress === null) return null;
  if (progress.agentsTotal > 0) {
    return `${String(progress.agentsDone)} of ${plural(progress.agentsTotal, 'agent')} done`;
  }
  if (progress.stepsTotal > 0) {
    return `${String(progress.stepsDone)} of ${plural(progress.stepsTotal, 'step')} done`;
  }
  return null;
}

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const SHORT = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });

/** An amount of US dollars: "$2.40". */
export function money(usd: number): string {
  return DOLLARS.format(usd);
}

/** A large count kept short: "1.2 M", "340 k", "950". */
export function amount(value: number): string {
  if (value >= 1_000_000) return `${SHORT.format(value / 1_000_000)} M`;
  if (value >= 10_000) return `${SHORT.format(value / 1_000)} k`;
  return SHORT.format(value);
}

/** The budgets of a team, in the order they are shown. */
const BUDGETS = [
  ['spendUsd', 'Spend', money],
  ['tokens', 'Tokens', amount],
  ['minutes', 'Time', (minutes: number) => `${SHORT.format(minutes)} min`],
  ['agents', 'Agents', (count: number) => SHORT.format(count)],
  ['liveAgents', 'Live agents', (count: number) => SHORT.format(count)],
  ['depth', 'Depth', (count: number) => SHORT.format(count)],
] as const;

export interface BudgetRow {
  /** Which budget, as Conductor names it. */
  name: (typeof BUDGETS)[number][0];
  /** It in words: "Spend $2.40 of $10.00 (estimated)". */
  words: string;
  /** How much of it is used, from 0 to 1, or null when it has no limit. */
  share: number | null;
  /** Whether the team is held at its budgets and this one is used up: one of the reasons it is held. */
  capped: boolean;
}

/**
 * A team's budgets, each in words with how much of it is used. A budget
 * Conductor did not give is left out. One used up is marked only while the
 * team is held at its budgets: a team that uses all the depth or the live
 * agents it may have is working as it should, not waiting for anyone.
 */
export function budgetRows(budgets: MissionBudgets | null, state: Swarm['state']): BudgetRow[] {
  if (budgets === null) return [];
  return BUDGETS.flatMap(([name, label, value]) => {
    const budget: Budget | null = budgets[name];
    if (budget === null) return [];
    const { used, limit } = budget;
    const estimated = name === 'spendUsd' && budgets.spendEstimated ? ' (estimated)' : '';
    const of = limit === null ? '' : ` of ${value(limit)}`;
    return [
      {
        name,
        words: `${label} ${value(used)}${of}${estimated}`,
        share: limit === null || limit <= 0 ? null : Math.min(1, used / limit),
        capped: state === 'capped' && limit !== null && limit > 0 && used >= limit,
      },
    ];
  });
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** A moment on the user's clock: "14:02" today, else "12 Mar 14:02". */
export function clockWords(at: string, now: Date): string {
  const date = new Date(at);
  const time = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  if (sameDay(date, now)) return time;
  const day = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' }).format(date);
  return `${day} ${time}`;
}

/**
 * A moment to come, on the user's clock: "at 16:00" today, "tomorrow at
 * 00:05", else "on 14 Mar at 16:00". The day words are the server's, so a
 * deadline just past midnight reads the same on a card as on its need.
 */
function laterWords(at: string, now: Date): string {
  const date = new Date(at);
  const words = clockWords(at, now);
  if (sameDay(date, now)) return `at ${words}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (sameDay(date, tomorrow)) return `tomorrow at ${words.replace(/^.* /, '')}`;
  return `on ${words.replace(/ (\S+)$/, ' at $1')}`;
}

/**
 * What the card of a team that waits says of its asks: when the newest
 * came in, as the need on the overview counts it, and what happens if
 * nobody answers. Conductor denies an approval that has a deadline; the
 * rest wait as long as it takes.
 */
export function waitingWords(
  waiting: NonNullable<Swarm['waiting']>,
  now: Date,
): { asked: string; risk: string } {
  const who = waiting.count === 1 ? 'Conductor asked' : 'Conductor last asked';
  return {
    asked: `${who} ${forWords(waiting.since, now)} ago. It is answered in Conductor.`,
    risk:
      waiting.expiresAt === null
        ? 'The team waits until you answer.'
        : `Denied ${laterWords(waiting.expiresAt, now)} if unanswered.`,
  };
}

/** A share of a window as a whole percent. Conductor may give it from 0 to 1 or from 0 to 100. */
function percent(share: number): number {
  return Math.round(share <= 1 ? share * 100 : share);
}

/**
 * What Conductor says of itself, in one line: "Conductor: today $4.20 of
 * $25.00 (estimated) · Claude plan 62% of the window, resets at 16:00".
 * When it is not live, the line says when it was read, as a team does.
 */
export function conductorLine(conductor: AgentsConductor, now: Date): string {
  const { live, readAt } = conductor;
  const head =
    live || readAt === null ? 'Conductor' : `Conductor, last known at ${clockWords(readAt, now)}`;
  const spend = conductor.budgets.find((budget) => budget.name === 'spendUsd');
  const parts = [
    spend === undefined
      ? null
      : `today ${money(spend.used)}${spend.limit === null ? '' : ` of ${money(spend.limit)}`}${
          spend.estimated ? ' (estimated)' : ''
        }`,
    ...conductor.usage.map(
      (source) =>
        `${source.name} ${String(percent(source.usedShare))}% of the window${
          source.resetsAt === null ? '' : `, resets ${laterWords(source.resetsAt, now)}`
        }`,
    ),
  ].filter((part) => part !== null);
  return parts.length === 0
    ? 'Conductor is connected, and said nothing of its budgets.'
    : `${head}: ${parts.join(' · ')}`;
}

/** What holds every team, while Conductor is live: the kill switch, else a hold on everything. */
export function holdWords(conductor: AgentsConductor | null): string | null {
  if (conductor?.live !== true) return null;
  if (conductor.killed) return "Conductor's kill switch was used";
  return conductor.onHold ? 'Everything is on hold in Conductor' : null;
}

/** Where what is shown of a team comes from, and how old it is. */
export function freshness(swarm: Swarm, now: Date): string {
  const { source, readAt, live } = swarm;
  if (source === 'sessions') return 'From hook events';
  if (readAt === null) return source === 'manifest' ? 'From the swarm file' : 'From Conductor';
  if (source === 'manifest') return `Last known, from the swarm file, ${clockWords(readAt, now)}`;
  return live
    ? `From Conductor, ${ageWords(readAt, now)}`
    : `Last known, from Conductor, ${clockWords(readAt, now)}`;
}

/** How long an agent has been at it, or was: "34 min". Null when it never started. */
export function elapsedWords(agent: SwarmAgent, now: Date): string | null {
  if (agent.startedAt === null) return null;
  const end = agent.endedAt === null ? now.getTime() : Date.parse(agent.endedAt);
  return activeWords(Math.max(0, end - Date.parse(agent.startedAt)));
}

/** What the teams are, in a few words: "3 teams, 2 under way". Only a live team is said to be under way. */
export function teamsSummary(swarms: readonly Swarm[]): string {
  if (swarms.length === 0) return 'No team of Conductor’s this week';
  const open = swarms.filter(
    (swarm) => swarm.live && swarm.state !== null && OPEN_MISSION_STATES.includes(swarm.state),
  ).length;
  return open === 0
    ? plural(swarms.length, 'team')
    : `${plural(swarms.length, 'team')}, ${String(open)} under way`;
}

/** Where a team is on the page, for a link from elsewhere: Moving's "Show team" comes here. */
export const teamAnchor = (id: string) => `mission-${id}`;

/**
 * The teams that wait for the user, while Conductor is live: the ones that
 * ask something first, as their needs are the more urgent, then the ones
 * whose result is ready to review or that are held at their budget, in the
 * order Needs you has their needs: by urgency, by kind, the longest waiting
 * first. Each is a need on the overview too, so both pages list the same teams.
 */
export function waitingTeams(swarms: readonly Swarm[]): Swarm[] {
  const turns = swarms.flatMap((swarm) =>
    swarm.waiting === null && swarm.turn !== null ? [{ swarm, need: swarm.turn }] : [],
  );
  turns.sort(
    ({ need: a }, { need: b }) =>
      compareUrgency(a.urgency, b.urgency) ||
      NEED_KINDS.indexOf(a.kind) - NEED_KINDS.indexOf(b.kind) ||
      a.since.localeCompare(b.since) ||
      a.id.localeCompare(b.id),
  );
  return [...swarms.filter((swarm) => swarm.waiting !== null), ...turns.map(({ swarm }) => swarm)];
}

/**
 * The sessions that wait for the user: the user's own, and those of a team
 * that does not speak for them (Conductor is off, not live, or the mission
 * is not open), so that an agent that waits is never lost. The latest first.
 */
export function waitingSessions(agents: Pick<Agents, 'sessions' | 'swarms'>): AgentSession[] {
  return unclaimedSessions(agents).filter((session) => session.state === 'waiting');
}

/**
 * The team a session works for, as its marks say: for a session of a team
 * that is shown with the user's own, so it still leads to its mission in
 * Conductor. Undefined for the user's own sessions.
 */
export function teamOf(session: AgentSession, swarms: readonly Swarm[]): Swarm | undefined {
  const id = session.mission?.id;
  return id === undefined ? undefined : swarms.find((swarm) => swarm.id === id);
}

/** What an agent's link into Conductor says, and the name a screen reader gives it, by the page it opens. */
export const AGENT_LINK_WORDS: Record<
  SwarmAgentLink,
  { word: string; name: (agent: string) => string }
> = {
  agent: { word: 'Open agent', name: (agent) => `Open agent ${agent}` },
  mission: { word: 'Open mission', name: (agent) => `Open mission of ${agent}` },
};

/** Whether the page has teams to show: some of late, or a Conductor that is connected and says how it stands. */
export function showsTeams(agents: Pick<Agents, 'swarms' | 'conductor'>): boolean {
  return agents.swarms.length > 0 || agents.conductor?.state === 'connected';
}

/**
 * What the page is about, under its title: the sessions, Conductor's teams,
 * or both, as the page shows them. With reading sessions off and no team,
 * and before the first answer, it is still the sessions: that is what the
 * page tells how to turn on. Whichever it is, only what was done is shown.
 */
export function agentsSubtitle(
  agents: Pick<Agents, 'enabled' | 'swarms' | 'conductor'> | undefined,
): string {
  const sessions = 'Your Claude Code sessions on this machine';
  const teams = 'Conductor’s teams';
  const what =
    agents === undefined || !showsTeams(agents)
      ? sessions
      : agents.enabled
        ? `${sessions} and ${teams}`
        : teams;
  return `${what}: what they did, never what was said.`;
}
