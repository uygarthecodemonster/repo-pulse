import type { Action, AgentSession, NeedItem, Swarm } from '@repo-pulse/shared';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useArrivals } from '../lib/arrivals';
import { cn } from '../lib/cn';
import { exact, forWords, plural } from '../lib/time';
import { shortName } from '../overview/logic';
import { EDGE, RISK, TAG } from '../overview/needs-lane';
import { Lane, LaneCount } from '../overview/parts';
import { repoPath } from '../repos/marks';
import { ActionButton } from '../ui/action-button';
import { buttonClass } from '../ui/button';
import { Age } from '../ui/age';
import { Disc, URGENCY_WORD } from '../ui/disc';
import { Glyph } from '../ui/glyph';
import { Icon } from '../ui/icons';
import { activeWords, restSummary, STATE, tokenWords } from './logic';
import { teamAnchor, teamOf, waitingWords } from './team-logic';

/** The command that makes a waiting session show up the moment it stops. */
export const INSTALL_HOOKS = 'repo-pulse claude install-hooks';

/** What can be done about a session: go to where it runs, or take its command along. */
export function sessionActions(session: AgentSession): Action[] {
  const resume: Action = { label: 'Copy resume command', method: 'copy', target: session.resume };
  return session.editor === null
    ? [resume]
    : [{ label: 'Open in editor', method: 'editor', target: session.editor }, resume];
}

/**
 * The way into Conductor for a session of one of its teams that is shown
 * with the user's own: its mission's page. Nothing for the user's own
 * sessions, or when there is no Conductor to link to.
 */
export function OpenMission({ team, compact = false }: { team?: Swarm; compact?: boolean }) {
  if (team === undefined || team.link === null) return null;
  return (
    <ActionButton
      action={{ label: 'Open mission', method: 'link', target: team.link }}
      variant="quiet"
      compact={compact}
      name={`Open mission ${team.name}`}
    />
  );
}

/** Where a session works: its repository, as a link when there is a page for it, and its branch. */
function Place({ session }: { session: AgentSession }) {
  return (
    <>
      {session.repo === null ? (
        <span className="mono">{session.name}</span>
      ) : (
        <Link to={repoPath(session.repo)} className="mono hover:underline">
          {session.name}
        </Link>
      )}
      {session.branch !== null && <span className="mono text-muted"> {session.branch}</span>}
    </>
  );
}

/** What a session did, in counts. Nothing it said is known here. */
export function facts(session: AgentSession): string {
  return [
    `${activeWords(session.activeMs)} active`,
    plural(session.turns, 'prompt'),
    plural(session.toolCalls, 'tool call'),
    session.commits > 0 && plural(session.commits, 'commit'),
  ]
    .filter((part) => part !== false)
    .join(' · ');
}

function WaitingCard({
  session,
  team,
  fresh,
  now,
}: {
  session: AgentSession;
  /** The team it works for, when it is one of Conductor's. */
  team: Swarm | undefined;
  fresh: boolean;
  now: Date;
}) {
  const [primary, ...more] = sessionActions(session);
  const since = session.waitingSince ?? session.lastAt;
  return (
    <li
      className={cn(
        'flex gap-3 rounded-lg bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--st-fail)] max-sm:p-3',
        fresh && 'fresh',
      )}
    >
      <Disc urgency="now" kind="agent-waiting" size="lg" />
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex items-center gap-2 text-xs">
          <span className="rounded-sm bg-fail px-1.5 font-bold text-surface">Now</span>
          <span className="truncate">
            <Place session={session} />
          </span>
          <Age at={since} now={now} />
        </p>
        <h3 className="text-md font-semibold">{session.title ?? `Waiting in ${session.name}`}</h3>
        <p className="mt-0.5 text-sm text-muted">
          Stopped to ask for a permission or an answer {forWords(since, now)} ago. {facts(session)}.
        </p>
        <p className="text-sm font-medium text-fail-fg">It does nothing until you answer.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {primary !== undefined && <ActionButton action={primary} variant="primary" />}
          {more.map((action) => (
            <ActionButton key={action.label} action={action} variant="quiet" />
          ))}
          <OpenMission team={team} />
        </div>
      </div>
    </li>
  );
}

/**
 * A team of Conductor's that waits for the user: its approvals and
 * questions in one card, answered in Conductor, never here.
 */
function TeamCard({
  swarm,
  waiting,
  fresh,
  now,
}: {
  swarm: Swarm;
  waiting: NonNullable<Swarm['waiting']>;
  fresh: boolean;
  now: Date;
}) {
  const words = waitingWords(waiting, now);
  return (
    <li
      className={cn(
        'flex gap-3 rounded-lg bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--st-fail)] max-sm:p-3',
        fresh && 'fresh',
      )}
    >
      <Disc urgency="now" kind="mission-waiting" size="lg" />
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex items-center gap-2 text-xs">
          <span className="rounded-sm bg-fail px-1.5 font-bold text-surface">Now</span>
          {swarm.repo !== null && <span className="mono truncate">{shortName(swarm.repo)}</span>}
          <Age at={waiting.since} now={now} />
        </p>
        <h3 className="text-md font-semibold">{waiting.title}</h3>
        <p className="mt-0.5 text-sm text-muted">{words.asked}</p>
        <p className="text-sm font-medium text-fail-fg">{words.risk}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ActionButton
            action={{ label: 'Answer in Conductor', method: 'link', target: waiting.link }}
            variant="primary"
            name={`Answer in Conductor for ${swarm.name}`}
          />
          <a
            href={`#${teamAnchor(swarm.id)}`}
            aria-label={`Show team of ${swarm.name}`}
            className={buttonClass('quiet')}
          >
            Show team
          </a>
        </div>
      </div>
    </li>
  );
}

/**
 * A team of Conductor's whose result is ready to review, or which is held
 * at its budget: its need on the overview, in the same words and with the
 * same next step, which is taken in Conductor.
 */
function TurnCard({
  swarm,
  need,
  fresh,
  now,
}: {
  swarm: Swarm;
  need: NeedItem;
  fresh: boolean;
  now: Date;
}) {
  return (
    <li
      className={cn(
        'flex gap-3 rounded-lg bg-surface p-4 shadow-[inset_0_0_0_1.5px_var(--edge)] max-sm:p-3',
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
          <span className="mono truncate">{shortName(need.repo)}</span>
          <Age at={need.since} now={now} />
        </p>
        <h3 className="text-md font-semibold">{need.title}</h3>
        <p className="mt-0.5 text-sm text-muted">{need.evidence}</p>
        <p className={cn('text-sm font-medium', RISK[need.urgency])}>{need.risk}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {[need.primary, ...need.more.slice(0, 1)].map((action, index) => (
            <ActionButton
              key={action.label}
              action={action}
              variant={index === 0 ? 'primary' : 'quiet'}
              name={`${action.label} for ${swarm.name}`}
            />
          ))}
          <a
            href={`#${teamAnchor(swarm.id)}`}
            aria-label={`Show team of ${swarm.name}`}
            className={buttonClass('quiet')}
          >
            Show team
          </a>
        </div>
      </div>
    </li>
  );
}

export interface LiveProps {
  sessions: readonly AgentSession[];
  now: Date;
}

export interface WaitingProps extends LiveProps {
  /** Conductor's teams that wait for the user, while it is live: to answer, to review, or held at a budget. */
  teams?: readonly Swarm[];
  /** All of Conductor's teams, for the mission a session of one of them opens in Conductor. */
  swarms?: readonly Swarm[];
}

/** What the lane says it holds: agents that stopped to ask, teams that wait, or both. */
export function waitingSummary(sessions: number, teams: number): string {
  if (teams === 0) return sessions === 1 ? 'An agent stopped to ask' : 'Agents stopped to ask';
  if (sessions === 0) return teams === 1 ? 'A team waits for you' : 'Teams wait for you';
  return 'Agents and teams wait for you';
}

/** The sessions that stopped to ask, and the teams that wait. They come before everything else on the page. */
export function WaitingLane({ sessions, teams = [], swarms = [], now }: WaitingProps) {
  const arrived = useArrivals([
    ...sessions.map((session) => session.id),
    ...teams.map((swarm) => `team:${swarm.id}`),
  ]);
  if (sessions.length === 0 && teams.length === 0) {
    return (
      <Lane
        zone="done"
        id="lane-waiting"
        head={<Glyph kind="ok" size={40} />}
        title="Waiting for you"
        summary="No agent is waiting for you"
      >
        <div className="grid gap-2 rounded-lg bg-surface p-4">
          <p className="text-sm text-muted">
            A session that stops to ask for a permission or an answer shows up here the moment it
            does, once Claude Code has the hooks that tell repo-pulse. Without them such a session
            is listed as unknown.
          </p>
          <p>
            <ActionButton
              action={{
                label: 'Copy the command that installs the hooks',
                method: 'copy',
                target: INSTALL_HOOKS,
              }}
            />
          </p>
        </div>
      </Lane>
    );
  }
  // Red only while something asks to be answered now; a review or a budget alone is amber, as in Needs you.
  const urgent =
    sessions.length > 0 ||
    teams.some((swarm) => swarm.waiting !== null || swarm.turn?.urgency === 'now');
  return (
    <Lane
      zone="needs"
      id="lane-waiting"
      head={
        <LaneCount
          value={sessions.length + teams.length}
          className={urgent ? 'text-fail-fg' : 'text-warn-fg'}
        />
      }
      title="Waiting for you"
      summary={waitingSummary(sessions.length, teams.length)}
    >
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {teams.flatMap((swarm) => {
          const fresh = arrived.has(`team:${swarm.id}`);
          if (swarm.waiting !== null) {
            return [
              <TeamCard
                key={`team:${swarm.id}`}
                swarm={swarm}
                waiting={swarm.waiting}
                fresh={fresh}
                now={now}
              />,
            ];
          }
          if (swarm.turn !== null) {
            return [
              <TurnCard
                key={`team:${swarm.id}`}
                swarm={swarm}
                need={swarm.turn}
                fresh={fresh}
                now={now}
              />,
            ];
          }
          return [];
        })}
        {sessions.map((session) => (
          <WaitingCard
            key={session.id}
            session={session}
            team={teamOf(session, swarms)}
            fresh={arrived.has(session.id)}
            now={now}
          />
        ))}
      </ul>
    </Lane>
  );
}

/** The sessions at work right now. Nothing here needs the user. */
export function WorkingLane({ sessions, now }: LiveProps) {
  const arrived = useArrivals(sessions.map((session) => session.id));
  return (
    <Lane
      zone="moving"
      id="lane-working"
      head={<LaneCount value={sessions.length} className="text-run-fg" />}
      title="Working"
      summary={
        sessions.length === 0
          ? 'No agent is at work right now'
          : `${plural(sessions.length, 'agent')} at work right now`
      }
    >
      {sessions.length === 0 ? (
        <p className="rounded-lg bg-surface p-4 text-sm text-muted">
          A session appears here while it writes to its transcript, and for a few minutes after.
        </p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {sessions.map((session) => (
            <li
              key={session.id}
              className={cn(
                'flex min-h-[52px] items-center gap-3 rounded-lg bg-surface px-3 py-2',
                arrived.has(session.id) && 'fresh',
              )}
            >
              <span className="grid size-7 flex-none place-items-center rounded-full bg-run-bg">
                <Glyph kind="run" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {session.title ?? <Place session={session} />}
                </p>
                <p className="truncate text-sm text-muted">
                  {session.title !== null && (
                    <span className="mr-1 text-fg">
                      <Place session={session} />
                    </span>
                  )}
                  {facts(session)}
                </p>
              </div>
              <Tip since={session.activeSince} now={now} />
            </li>
          ))}
        </ul>
      )}
    </Lane>
  );
}

/** For how long a session has been at it. */
function Tip({ since, now }: { since: string; now: Date }) {
  return (
    <span className="flex-none text-xs text-muted" title={`At work since ${exact(since)}`}>
      for {forWords(since, now)}
    </span>
  );
}

function Detail({ session, id }: { session: AgentSession; id: string }) {
  const top = Math.max(1, ...session.tools.map((tool) => tool.count));
  const shown = session.tools.reduce((sum, tool) => sum + tool.count, 0);
  return (
    <div
      id={id}
      className="grid gap-3 border-t border-line-subtle px-3 py-3 pl-12 text-sm max-sm:pl-3"
    >
      <p className="text-muted">{STATE[session.state].meaning}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
        <dt className="text-muted">Started</dt>
        <dd>{exact(session.startedAt)}</dd>
        <dt className="text-muted">Last active</dt>
        <dd>{exact(session.lastAt)}</dd>
        <dt className="text-muted">Folder</dt>
        <dd className="mono break-all">{session.folder === '' ? 'Not known' : session.folder}</dd>
        {session.tokens !== null && (
          <>
            <dt className="text-muted">Tokens</dt>
            <dd>
              {tokenWords(session.tokens.input)} in, {tokenWords(session.tokens.output)} out
            </dd>
          </>
        )}
        {session.commits > 0 && (
          <>
            <dt className="text-muted">Commits</dt>
            <dd>
              Ran git commit {session.commits === 1 ? 'once' : `${String(session.commits)} times`}
            </dd>
          </>
        )}
      </dl>
      {session.tools.length > 0 && (
        <div>
          <p className="mb-1 text-muted">
            Tools it called most
            {session.toolCalls > shown && `, of ${plural(session.toolCalls, 'call')} in all`}
          </p>
          <ul className="grid max-w-[420px] gap-1">
            {session.tools.map((tool) => (
              <li key={tool.name} className="flex items-center gap-3">
                <span className="mono w-24 flex-none truncate">{tool.name}</span>
                <span className="h-2 flex-1">
                  <span
                    className="block h-full rounded-r-sm bg-series-1"
                    style={{ width: `${String(Math.max(1, (tool.count / top) * 100))}%` }}
                  />
                </span>
                <span className="w-10 flex-none text-right">{tool.count.toLocaleString('en')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {sessionActions(session).map((action) => (
          <ActionButton key={action.label} action={action} />
        ))}
      </div>
    </div>
  );
}

function SessionRow({ session, now }: { session: AgentSession; now: Date }) {
  const [open, setOpen] = useState(false);
  const state = STATE[session.state];
  const detail = `session-${session.id}`;
  return (
    <li className="rounded-lg bg-surface">
      <div className="flex min-h-[46px] items-center gap-3 px-3 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detail}
          aria-label={`${open ? 'Hide' : 'Show'} what the session in ${session.name} did`}
          className="grid size-6 flex-none cursor-pointer place-items-center rounded-md text-muted hover:bg-hover hover:text-fg"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <Icon
            icon={ChevronRight}
            size={15}
            className={cn('transition-transform duration-100', open && 'rotate-90')}
          />
        </button>
        <span className="flex w-[104px] flex-none items-center gap-2 max-sm:w-auto">
          <Glyph kind={state.glyph} />
          <span className={cn('max-sm:sr-only', session.state !== 'done' && 'font-medium')}>
            {state.word}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate">
            {session.title !== null && <span className="mr-2 font-medium">{session.title}</span>}
            <Place session={session} />
          </p>
          <p className="truncate text-sm text-muted">{facts(session)}</p>
        </div>
        <Age at={session.lastAt} now={now} className="min-w-[30px] text-right" />
      </div>
      {open && <Detail session={session} id={detail} />}
    </li>
  );
}

/** As many sessions as fit above the charts. The rest are one press away. */
export const SHOWN_SESSIONS = 6;

/** The sessions of the last days that are not live: finished, failed, or gone quiet. */
export function SessionList({ sessions, now }: LiveProps) {
  const [all, setAll] = useState(false);
  const shown = all ? sessions : sessions.slice(0, SHOWN_SESSIONS);
  return (
    <section aria-labelledby="sessions-recent" className="min-w-0">
      <header className="mb-2 flex items-baseline gap-3 px-1">
        <h2 id="sessions-recent" className="text-md font-semibold">
          Earlier this week
        </h2>
        <p className="text-sm text-muted">{restSummary(sessions)}</p>
      </header>
      {sessions.length > 0 && (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
          {shown.map((session) => (
            <SessionRow key={session.id} session={session} now={now} />
          ))}
        </ul>
      )}
      {sessions.length > SHOWN_SESSIONS && (
        <button
          type="button"
          aria-expanded={all}
          className="mt-2 cursor-pointer rounded-sm px-1 text-sm text-muted underline decoration-line-strong underline-offset-2 hover:text-fg"
          onClick={() => {
            setAll(!all);
          }}
        >
          {all ? 'Show fewer' : `Show all ${String(sessions.length)} sessions`}
        </button>
      )}
    </section>
  );
}
