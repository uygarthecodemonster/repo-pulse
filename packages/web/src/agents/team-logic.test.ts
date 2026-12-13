import { MISSION_STATES } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { ago, conductor, NOW, session, swarm, teamAgent, teamNeed } from './agents.test-support';
import {
  AGENT_GLYPH,
  agentsSubtitle,
  amount,
  budgetRows,
  clockWords,
  conductorLine,
  doneWords,
  elapsedWords,
  freshness,
  holdWords,
  money,
  showsTeams,
  teamAnchor,
  teamsSummary,
  teamState,
  waitingSessions,
  waitingTeams,
  waitingWords,
} from './team-logic';

const words = (state: ReturnType<typeof teamState>) => `${state.glyph}: ${state.word}`;

describe('the words of Conductor’s teams', () => {
  it('colours only an agent that waits for the user, or whose failure does', () => {
    expect(AGENT_GLYPH).toEqual({
      waiting: 'wait',
      working: 'run',
      done: 'ok',
      failed: 'fail',
      idle: 'none',
      unknown: 'none',
    });
  });

  it('says how a team stands, and never lets a held or stalled one turn', () => {
    expect(
      Object.fromEntries(
        MISSION_STATES.map((state) => [state, words(teamState(swarm({ state }), false))]),
      ),
    ).toEqual({
      running: 'run: Running',
      held: 'none: Paused',
      capped: 'none: Paused',
      review: 'none: Ready to review',
      completed: 'ok: Completed',
      failed: 'fail: Failed',
      stopped: 'none: Stopped',
      unknown: 'none: Unknown',
    });
    expect(words(teamState(swarm({ stalled: true }), false))).toBe('none: Stalled');
    // Running when Conductor was last read, it may have stopped since: it does not turn.
    expect(words(teamState(swarm({ live: false }), false))).toBe('none: Running');
    // Everything on hold pauses every open team, and leaves the ended ones as they are.
    expect(words(teamState(swarm(), true))).toBe('none: Paused');
    expect(words(teamState(swarm({ state: 'completed' }), true))).toBe('ok: Completed');
  });

  it('says how a team Conductor never described stands, by its sessions', () => {
    const team = (states: ('waiting' | 'working' | 'done' | 'unknown')[], claimed = false) =>
      words(
        teamState(
          swarm({
            state: null,
            claimed,
            sessions: states.map((state, index) => session({ id: String(index), state })),
          }),
          false,
        ),
      );
    expect(team(['done', 'waiting', 'working'])).toBe('wait: Waiting for you');
    expect(team(['waiting', 'working'], true)).toBe('run: Working');
    expect(team(['done', 'done'])).toBe('ok: Done');
    expect(team(['done', 'unknown'])).toBe('none: Unknown');
    expect(team([])).toBe('none: Unknown');
  });

  it('says how far along a team is, by its agents or else its steps', () => {
    expect(doneWords({ agentsDone: 3, agentsTotal: 7, stepsDone: 0, stepsTotal: 0 })).toBe(
      '3 of 7 agents done',
    );
    expect(doneWords({ agentsDone: 0, agentsTotal: 1, stepsDone: 0, stepsTotal: 0 })).toBe(
      '0 of 1 agent done',
    );
    expect(doneWords({ agentsDone: 0, agentsTotal: 0, stepsDone: 2, stepsTotal: 5 })).toBe(
      '2 of 5 steps done',
    );
    expect(doneWords({ agentsDone: 0, agentsTotal: 0, stepsDone: 0, stepsTotal: 0 })).toBeNull();
    expect(doneWords(null)).toBeNull();
  });

  it('puts each budget in words, with how much of it is used, and marks the ones that hold it', () => {
    expect(money(2.4)).toBe('$2.40');
    expect(amount(950)).toBe('950');
    expect(amount(340_000)).toBe('340 k');
    expect(amount(1_200_000)).toBe('1.2 M');
    expect(budgetRows(swarm().budgets, 'running')).toEqual([
      { name: 'spendUsd', words: 'Spend $2.40 of $10.00 (estimated)', share: 0.24, capped: false },
      { name: 'tokens', words: 'Tokens 1.2 M of 3 M', share: 0.4, capped: false },
      { name: 'minutes', words: 'Time 34 min of 90 min', share: 34 / 90, capped: false },
      { name: 'agents', words: 'Agents 7 of 12', share: 7 / 12, capped: false },
    ]);
    const full = {
      spendUsd: { used: 10.5, limit: 10 },
      tokens: { used: 500, limit: null },
      minutes: null,
      agents: { used: 1, limit: 0 },
      liveAgents: { used: 2, limit: 4 },
      depth: { used: 3, limit: 3 },
      spendEstimated: false,
    };
    // Held at its budgets: the ones used up say why. A limit of nothing holds nothing.
    expect(budgetRows(full, 'capped')).toEqual([
      { name: 'spendUsd', words: 'Spend $10.50 of $10.00', share: 1, capped: true },
      { name: 'tokens', words: 'Tokens 500', share: null, capped: false },
      { name: 'agents', words: 'Agents 1 of 0', share: null, capped: false },
      { name: 'liveAgents', words: 'Live agents 2 of 4', share: 0.5, capped: false },
      { name: 'depth', words: 'Depth 3 of 3', share: 1, capped: true },
    ]);
    // A running team that uses all the depth it may have is working as it should.
    expect(budgetRows(full, 'running').filter((row) => row.capped)).toEqual([]);
    expect(budgetRows(null, 'running')).toEqual([]);
  });

  it('says what Conductor says of itself in one line, on the user’s clock', () => {
    expect(conductorLine(conductor(), NOW)).toBe(
      'Conductor: today $4.20 of $25.00 (estimated) · Claude plan 62% of the window, resets at 16:00',
    );
    expect(
      conductorLine(
        conductor({
          budgets: [{ name: 'spendUsd', used: 1, limit: null, estimated: false }],
          usage: [
            { name: 'Weekly', usedShare: 41, resetsAt: '2026-03-16T08:00:00.000Z' },
            { name: 'Other', usedShare: 0.1, resetsAt: null },
          ],
        }),
        NOW,
      ),
    ).toBe(
      'Conductor: today $1.00 · Weekly 41% of the window, resets on 16 Mar at 09:00 · Other 10% of the window',
    );
    // Not live, the line says when Conductor said it.
    expect(conductorLine(conductor({ live: false, readAt: ago(58) }), NOW)).toBe(
      'Conductor, last known at 14:02: today $4.20 of $25.00 (estimated) · Claude plan 62% of the window, resets at 16:00',
    );
    expect(conductorLine(conductor({ budgets: [], usage: [] }), NOW)).toBe(
      'Conductor is connected, and said nothing of its budgets.',
    );
  });

  it('says when a team last asked, and what happens if nobody answers, on the user’s clock', () => {
    const waiting = { count: 1, link: 'x', title: 't', since: ago(3), expiresAt: null };
    expect(waitingWords(waiting, NOW)).toEqual({
      asked: 'Conductor asked 3 minutes ago. It is answered in Conductor.',
      risk: 'The team waits until you answer.',
    });
    // Conductor denies an approval with a deadline; the card says when, as the need does.
    expect(waitingWords({ ...waiting, count: 2, expiresAt: ago(-14) }, NOW)).toEqual({
      asked: 'Conductor last asked 3 minutes ago. It is answered in Conductor.',
      risk: 'Denied at 15:14 if unanswered.',
    });
    // Past midnight it is tomorrow, as the need says it; later than that, a date.
    expect(waitingWords({ ...waiting, expiresAt: '2026-03-14T08:00:00.000Z' }, NOW).risk).toBe(
      'Denied tomorrow at 09:00 if unanswered.',
    );
    expect(waitingWords({ ...waiting, expiresAt: '2026-03-15T08:00:00.000Z' }, NOW).risk).toBe(
      'Denied on 15 Mar at 09:00 if unanswered.',
    );
  });

  it('says what holds every team, only while Conductor is live', () => {
    expect(holdWords(conductor({ killed: true, onHold: true }))).toBe(
      "Conductor's kill switch was used",
    );
    expect(holdWords(conductor({ onHold: true }))).toBe('Everything is on hold in Conductor');
    expect(holdWords(conductor())).toBeNull();
    expect(holdWords(conductor({ onHold: true, live: false }))).toBeNull();
    expect(holdWords(null)).toBeNull();
  });

  it('says where what is shown of a team comes from, and how old it is', () => {
    expect(clockWords(ago(58), NOW)).toBe('14:02');
    expect(clockWords(ago(24 * 60 + 58), NOW)).toBe('12 Mar 14:02');
    expect(freshness(swarm(), NOW)).toBe('From Conductor, just now');
    expect(freshness(swarm({ readAt: ago(3) }), NOW)).toBe('From Conductor, 3 minutes ago');
    expect(freshness(swarm({ live: false, readAt: ago(58) }), NOW)).toBe(
      'Last known, from Conductor, 14:02',
    );
    expect(freshness(swarm({ source: 'manifest', live: false, readAt: ago(58) }), NOW)).toBe(
      'Last known, from the swarm file, 14:02',
    );
    expect(freshness(swarm({ source: 'sessions', readAt: ago(1) }), NOW)).toBe('From hook events');
    expect(freshness(swarm({ readAt: null }), NOW)).toBe('From Conductor');
    expect(freshness(swarm({ source: 'manifest', readAt: null }), NOW)).toBe('From the swarm file');
  });

  it('says how long an agent has been at it, or was', () => {
    expect(elapsedWords(teamAgent('a'), NOW)).toBe('34 min');
    expect(elapsedWords(teamAgent('a', { startedAt: ago(90), endedAt: ago(30) }), NOW)).toBe('1 h');
    expect(elapsedWords(teamAgent('a', { startedAt: null }), NOW)).toBeNull();
  });

  it('counts the teams, and the ones under way', () => {
    expect(teamsSummary([])).toBe('No team of Conductor’s this week');
    expect(teamsSummary([swarm(), swarm({ id: 'm-2', state: 'completed' })])).toBe(
      '2 teams, 1 under way',
    );
    expect(teamsSummary([swarm({ state: null })])).toBe('1 team');
    // Running when Conductor was last read is not said to be under way.
    expect(teamsSummary([swarm({ live: false })])).toBe('1 team');
  });

  it('finds what waits for the user among the teams', () => {
    const own = session({ id: 'own', state: 'waiting', lastAt: ago(9) });
    const stray = session({ id: 'stray', state: 'waiting', lastAt: ago(2) });
    const kept = session({ id: 'kept', state: 'waiting', lastAt: ago(1) });
    const agents = {
      sessions: [own, session({ id: 'done' })],
      swarms: [
        swarm({ id: 'm-1', claimed: false, waiting: null, sessions: [stray] }),
        swarm({ id: 'm-2', claimed: true, sessions: [kept] }),
      ],
    };
    expect(waitingSessions(agents).map((entry) => entry.id)).toEqual(['stray', 'own']);
    expect(waitingTeams(agents.swarms).map((entry) => entry.id)).toEqual(['m-2']);
    expect(teamAnchor('m-2')).toBe('mission-m-2');
  });

  it('counts a team ready to review or held at its budget among those that wait, after those that ask', () => {
    const review = swarm({ id: 'm-2', state: 'review', waiting: null, turn: teamNeed() });
    const held = swarm({
      id: 'm-3',
      state: 'capped',
      waiting: null,
      turn: teamNeed({ id: 'mission-capped:m-3', kind: 'mission-capped' }),
    });
    const asking = swarm({ id: 'm-1' });
    const idle = swarm({ id: 'm-4', waiting: null });
    expect(waitingTeams([review, idle, asking, held]).map((entry) => entry.id)).toEqual([
      'm-1',
      'm-2',
      'm-3',
    ]);
    // As Needs you has them: a result to review before a budget, however the list has them.
    expect(waitingTeams([held, idle, review]).map((entry) => entry.id)).toEqual(['m-2', 'm-3']);
    // Of one kind, the one that has waited longest first.
    const older = swarm({
      id: 'm-5',
      waiting: null,
      turn: teamNeed({ id: 'mission-review:m-5', since: ago(40) }),
    });
    expect(waitingTeams([held, review, older]).map((entry) => entry.id)).toEqual([
      'm-5',
      'm-2',
      'm-3',
    ]);
  });

  it('shows the teams when there are some, or when Conductor is connected', () => {
    expect(showsTeams({ swarms: [swarm()], conductor: null })).toBe(true);
    expect(showsTeams({ swarms: [], conductor: conductor() })).toBe(true);
    expect(showsTeams({ swarms: [], conductor: conductor({ state: 'not-running' }) })).toBe(false);
    expect(showsTeams({ swarms: [], conductor: null })).toBe(false);
  });

  it('says what the page shows under its title: the sessions, the teams, or both', () => {
    const sessions =
      'Your Claude Code sessions on this machine: what they did, never what was said.';
    expect(agentsSubtitle(undefined)).toBe(sessions);
    expect(agentsSubtitle({ enabled: true, swarms: [], conductor: null })).toBe(sessions);
    expect(agentsSubtitle({ enabled: false, swarms: [], conductor: null })).toBe(sessions);
    expect(agentsSubtitle({ enabled: true, swarms: [swarm()], conductor: null })).toBe(
      'Your Claude Code sessions on this machine and Conductor’s teams: what they did, never what was said.',
    );
    expect(agentsSubtitle({ enabled: false, swarms: [], conductor: conductor() })).toBe(
      'Conductor’s teams: what they did, never what was said.',
    );
  });
});
