import { unclaimedSessions } from '@repo-pulse/shared';
import { Link } from 'react-router';
import { STATE } from '../agents/logic';
import { facts, OpenMission, sessionActions } from '../agents/sessions';
import { teamOf } from '../agents/team-logic';
import { useAgents } from '../lib/queries';
import { ActionButton } from '../ui/action-button';
import { Age } from '../ui/age';
import { Glyph } from '../ui/glyph';
import { Block, Nothing } from './blocks';

/** As many sessions as the block lists. The Agents view has them all. */
const LISTED = 5;

/**
 * The agent sessions of the last seven days in one repository: the one
 * that waits for the user first, with the way to it. A session of one of
 * Conductor's teams is listed while its team does not speak for it, so
 * one that waits is never lost, with its mission in Conductor; the Agents
 * view has the teams.
 */
export function AgentSessions({ repo, now }: { repo: string; now: Date }) {
  const agents = useAgents().data;
  const sessions =
    agents === undefined
      ? []
      : unclaimedSessions(agents).filter((session) => session.repo === repo);
  return (
    <Block
      id="block-agents"
      title="Agent sessions"
      count={sessions.length}
      aside={
        <Link to="/agents" className="text-muted hover:text-fg hover:underline">
          All agents
        </Link>
      }
    >
      {agents === undefined ? null : !agents.enabled ? (
        <Nothing>Reading agent sessions is turned off in the configuration.</Nothing>
      ) : sessions.length === 0 ? (
        <Nothing>No Claude Code session worked here in the last seven days.</Nothing>
      ) : (
        <ul>
          {sessions.slice(0, LISTED).map((session) => {
            const state = STATE[session.state];
            const [primary] = sessionActions(session);
            return (
              <li
                key={session.id}
                className="flex min-h-10 items-center gap-3 border-b border-line-subtle px-2 py-1.5"
              >
                <Glyph kind={state.glyph} />
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    <span className={session.state === 'done' ? undefined : 'font-medium'}>
                      {state.word}
                    </span>
                    {session.branch !== null && (
                      <span className="mono text-muted"> {session.branch}</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-muted">{session.title ?? facts(session)}</p>
                </div>
                {session.state === 'waiting' && primary !== undefined ? (
                  <ActionButton action={primary} compact />
                ) : (
                  <Age at={session.lastAt} now={now} />
                )}
                {/* After the session's own way back in, as on the Agents view. */}
                <OpenMission team={teamOf(session, agents.swarms)} compact />
              </li>
            );
          })}
          {sessions.length > LISTED && (
            <li className="px-2 py-1.5 text-sm text-muted">
              and {sessions.length - LISTED} more in the Agents view
            </li>
          )}
        </ul>
      )}
    </Block>
  );
}
