import type { AgentsConductor, Swarm, SwarmAgent } from '@repo-pulse/shared';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { cn } from '../lib/cn';
import { shortName } from '../overview/logic';
import { repoPath } from '../repos/marks';
import { buttonClass } from '../ui/button';
import { Glyph } from '../ui/glyph';
import { ACTION_ICON, Icon } from '../ui/icons';
import {
  AGENT_GLYPH,
  AGENT_LINK_WORDS,
  budgetRows,
  conductorLine,
  doneWords,
  elapsedWords,
  freshness,
  holdWords,
  money,
  teamAnchor,
  teamsSummary,
  teamState,
} from './team-logic';

/** A link into Conductor, which opens beside repo-pulse: acting on a team happens there. */
function ConductorLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={buttonClass('quiet')}
    >
      <Icon icon={ACTION_ICON.link} size={14} className="text-muted" />
      {children}
    </a>
  );
}

/** One agent, in its place in the outline. */
function AgentRow({ agent, now }: { agent: SwarmAgent; now: Date }) {
  const elapsed = elapsedWords(agent, now);
  return (
    <div className="flex min-h-[32px] flex-wrap items-center gap-x-3 gap-y-0.5 py-0.5 text-sm">
      <span className="flex w-[150px] flex-none items-center gap-2 max-sm:w-auto">
        <Glyph kind={AGENT_GLYPH[agent.state]} />
        <span
          className={cn(
            agent.state === 'waiting' && 'font-medium text-fg',
            agent.state === 'failed' && 'font-medium text-fail-fg',
            agent.state !== 'waiting' && agent.state !== 'failed' && 'text-muted',
          )}
        >
          {agent.word}
        </span>
      </span>
      <span className="mono min-w-0 truncate">{agent.name}</span>
      {elapsed !== null && <span className="text-muted">{elapsed}</span>}
      {agent.spendUsd !== null && <span className="text-muted">{money(agent.spendUsd)}</span>}
      {agent.link !== null && (
        <span className="ml-auto">
          <ConductorLink href={agent.link} label={AGENT_LINK_WORDS[agent.linkTo].name(agent.name)}>
            {AGENT_LINK_WORDS[agent.linkTo].word}
          </ConductorLink>
        </span>
      )}
    </div>
  );
}

/**
 * The agents of a team as an outline: lists in lists, each agent with the
 * ones it started under it, so a screen reader says how deep each one is.
 * The server has put them in order and broken any loop; an agent whose
 * parent is not listed is drawn at the top all the same.
 */
function Outline({
  agents,
  label,
  now,
}: {
  agents: readonly SwarmAgent[];
  label: string;
  now: Date;
}) {
  const ids = new Set(agents.map((agent) => agent.id));
  const under = new Map<string | null, SwarmAgent[]>();
  for (const agent of agents) {
    const parent = agent.parent !== null && ids.has(agent.parent) ? agent.parent : null;
    under.set(parent, [...(under.get(parent) ?? []), agent]);
  }
  const drawn = new Set<string>();
  const list = (parent: string | null, level: number) => {
    const shown = (under.get(parent) ?? []).filter((agent) => !drawn.has(agent.id));
    for (const agent of shown) drawn.add(agent.id);
    if (shown.length === 0) return null;
    return (
      // Indented three levels at most, so a deep team still fits a phone.
      <ul
        {...(level === 1 && { 'aria-label': label })}
        className={cn('grid', level > 1 && level <= 4 && 'border-l border-line-subtle pl-4')}
      >
        {shown.map((agent) => (
          <li key={agent.id}>
            <AgentRow agent={agent} now={now} />
            {list(agent.id, level + 1)}
          </li>
        ))}
      </ul>
    );
  };
  return list(null, 1);
}

/** One team: how it stands, its budgets, and its agents. */
function SwarmCard({ swarm, held, now }: { swarm: Swarm; held: boolean; now: Date }) {
  const state = teamState(swarm, held);
  const done = doneWords(swarm.progress);
  const budgets = budgetRows(swarm.budgets, swarm.state);
  const name = `${teamAnchor(swarm.id)}-name`;
  return (
    <article
      id={teamAnchor(swarm.id)}
      aria-labelledby={name}
      className="scroll-mt-4 rounded-lg bg-surface p-4 max-sm:p-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex flex-none items-center gap-2">
          <Glyph kind={state.glyph} />
          <span className="font-medium">{state.word}</span>
        </span>
        <h3 id={name} className="min-w-0 text-md font-semibold">
          {swarm.name}
        </h3>
        {swarm.repo !== null && (
          <Link to={repoPath(swarm.repo)} className="mono text-sm text-muted hover:underline">
            {shortName(swarm.repo)}
          </Link>
        )}
        {done !== null && <span className="text-sm text-muted">{done}</span>}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">{freshness(swarm, now)}</span>
          {swarm.link !== null && (
            <ConductorLink href={swarm.link} label={`Open mission ${swarm.name}`}>
              Open mission
            </ConductorLink>
          )}
        </span>
      </header>
      {budgets.length > 0 && (
        <ul
          aria-label="Budgets"
          className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 max-sm:grid-cols-1"
        >
          {budgets.map((budget) => (
            <li key={budget.name} className="grid gap-1 text-sm">
              <span className={cn(budget.capped && 'font-medium text-warn-fg')}>
                {budget.words}
              </span>
              {budget.share !== null && (
                // The words say it; the bar only shows it at a glance.
                <span
                  aria-hidden="true"
                  className="block h-1 overflow-hidden rounded-full bg-inset"
                >
                  <span
                    className={cn(
                      'block h-full rounded-full',
                      budget.capped ? 'bg-warn' : 'bg-line-strong',
                    )}
                    style={{ width: `${String(Math.round(budget.share * 100))}%` }}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        {swarm.agents.length === 0 ? (
          <p className="text-sm text-muted">No agent of this team is known yet.</p>
        ) : (
          <Outline agents={swarm.agents} label={`Agents of ${swarm.name}`} now={now} />
        )}
      </div>
    </article>
  );
}

export interface TeamsProps {
  swarms: readonly Swarm[];
  conductor: AgentsConductor | null;
  now: Date;
}

/**
 * Conductor's teams of late, each as a tree of its agents, with what
 * Conductor says of itself above them. Nothing here acts on a team: every
 * link leads into Conductor.
 */
export function Teams({ swarms, conductor, now }: TeamsProps) {
  const { hash } = useLocation();
  const hold = holdWords(conductor);
  const line = conductor?.state === 'connected' ? conductorLine(conductor, now) : null;
  // A link to a team ("Show team" in Moving) brings it into view once it is drawn.
  useEffect(() => {
    if (!hash.startsWith('#mission-')) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <section aria-labelledby="swarms" className="min-w-0">
      <header className="mb-2 flex items-baseline gap-3 px-1">
        <h2 id="swarms" className="text-md font-semibold">
          Teams
        </h2>
        <p className="text-sm text-muted">{teamsSummary(swarms)}</p>
      </header>
      {conductor !== null && (line !== null || hold !== null) && (
        // What is Conductor's own, over all its teams, is seen to on its front page.
        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
          <div className="grid min-w-0 flex-1 gap-1">
            {line !== null && <p className="text-sm text-muted">{line}</p>}
            {hold !== null && <p className="text-sm font-medium">{hold}</p>}
          </div>
          <ConductorLink href={conductor.link} label="Open Conductor">
            Open Conductor
          </ConductorLink>
        </div>
      )}
      {swarms.length > 0 && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {swarms.map((swarm) => (
            <SwarmCard key={swarm.id} swarm={swarm} held={hold !== null} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}
