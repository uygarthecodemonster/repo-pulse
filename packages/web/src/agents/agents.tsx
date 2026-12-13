import type { Agents } from '@repo-pulse/shared';
import { useNow } from '../lib/now';
import { useAgents } from '../lib/queries';
import { plural } from '../lib/time';
import { CommitsChart, HoursChart, Timeline } from './charts';
import { groupSessions, isEmpty } from './logic';
import { SessionList, WaitingLane, WorkingLane } from './sessions';
import { agentsSubtitle, showsTeams, waitingSessions, waitingTeams } from './team-logic';
import { Teams } from './teams';

const LANES = 'grid grid-cols-2 items-start gap-4 max-md:grid-cols-1 max-sm:gap-3';

/** The shape of the page before its first answer: the same boxes, at the same heights. */
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the agents" className="grid gap-4">
      <div className={LANES}>
        <div className="h-[212px] rounded-xl bg-surface" />
        <div className="h-[212px] rounded-xl bg-surface" />
      </div>
      <div className="h-[280px] rounded-xl bg-surface" />
    </div>
  );
}

/** What is told when there is nothing to draw, and what would change that. */
function Nothing({ agents }: { agents: Agents }) {
  return (
    <div className="grid max-w-[640px] gap-2 py-12 text-muted">
      {agents.enabled ? (
        <>
          <p className="text-lg font-semibold text-fg">No agent session found.</p>
          <p>
            repo-pulse reads the sessions Claude Code keeps on this machine, under{' '}
            <span className="mono">~/.claude</span>, and found none from the last twelve weeks. If
            yours are kept somewhere else, name the folder as{' '}
            <span className="mono">claude.dir</span> in the configuration.
          </p>
        </>
      ) : (
        <>
          <p className="text-lg font-semibold text-fg">Reading agent sessions is turned off.</p>
          <p>
            Set <span className="mono">claude.enabled = true</span> in the configuration to see what
            your Claude Code sessions are doing. Only what a session did is read: times, counts and
            the names of tools. Never what was said.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * What the user's coding agents are doing and have done, Conductor's teams
 * among them: the ones that wait for the user first, then the ones at work,
 * then the week. It shows what a session did, in times and counts, and
 * never what was said in it.
 */
export function AgentsPage() {
  const query = useAgents();
  const now = useNow();
  const agents = query.data;

  return (
    <>
      <header className="mb-3">
        <h1 className="text-xl font-semibold tracking-[-0.01em]">Agents</h1>
        <p className="text-sm text-muted">{agentsSubtitle(agents)}</p>
      </header>
      {agents === undefined ? (
        query.isError ? (
          <p className="py-12 text-muted">
            repo-pulse is not answering. This page fills in by itself when it is back.
          </p>
        ) : (
          <Skeleton />
        )
      ) : !agents.enabled ? (
        <Off agents={agents} now={now} />
      ) : isEmpty(agents) && !showsTeams(agents) ? (
        <Nothing agents={agents} />
      ) : (
        <Body agents={agents} now={now} />
      )}
    </>
  );
}

/**
 * With Claude Code's sessions not read: what Conductor says of its teams,
 * when there is any, and what would turn the sessions on.
 */
function Off({ agents, now }: { agents: Agents; now: Date }) {
  if (!showsTeams(agents)) return <Nothing agents={agents} />;
  const asking = waitingTeams(agents.swarms);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-sm:gap-3">
      {asking.length > 0 && <WaitingLane sessions={[]} teams={asking} now={now} />}
      <Teams swarms={agents.swarms} conductor={agents.conductor} now={now} />
      <Nothing agents={agents} />
    </div>
  );
}

function Body({ agents, now }: { agents: Agents; now: Date }) {
  const { working, rest } = groupSessions(agents.sessions);
  const waiting = waitingSessions(agents);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-sm:gap-3">
      {agents.unrecognised > 0 && (
        <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          {plural(agents.unrecognised, 'session file is', 'session files are')} in a format this
          version of repo-pulse does not recognise, and {agents.unrecognised === 1 ? 'is' : 'are'}{' '}
          left out. Claude Code may have changed how it writes them.
        </p>
      )}
      {showsTeams(agents) ? (
        // A team that waits is among the first things on the page; the teams come before the user's own sessions at work.
        <>
          <WaitingLane
            sessions={waiting}
            teams={waitingTeams(agents.swarms)}
            swarms={agents.swarms}
            now={now}
          />
          <Teams swarms={agents.swarms} conductor={agents.conductor} now={now} />
          <WorkingLane sessions={working} now={now} />
        </>
      ) : (
        <div className={LANES}>
          <WaitingLane sessions={waiting} now={now} />
          <WorkingLane sessions={working} now={now} />
        </div>
      )}
      <SessionList sessions={rest} now={now} />
      <Timeline timeline={agents.timeline} />
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1 max-sm:gap-3">
        <HoursChart weeks={agents.weeks} />
        <CommitsChart weeks={agents.weeks} />
      </div>
    </div>
  );
}
