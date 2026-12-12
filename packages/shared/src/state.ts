/**
 * The fixed vocabulary of states. Each state has one colour, one glyph and
 * one word everywhere in the product, so these lists are the single source
 * for all of them.
 */

/** The three states of work. Every item on the overview is in exactly one. */
export const WORK_STATES = ['needs', 'moving', 'done'] as const;
export type WorkState = (typeof WORK_STATES)[number];

/** How soon something that needs the user needs them, most urgent first. */
export const URGENCIES = ['now', 'soon', 'later'] as const;
export type Urgency = (typeof URGENCIES)[number];

/** The state of a set of checks, such as a CI run or the checks on a pull request. */
export const CHECK_STATES = ['failing', 'running', 'passing', 'none'] as const;
export type CheckState = (typeof CHECK_STATES)[number];

/**
 * The state of a coding agent's session. A session is `unknown` when nothing
 * says what it is doing: silence is never read as `done`.
 */
export const AGENT_STATES = ['waiting', 'working', 'done', 'failed', 'unknown'] as const;
export type AgentState = (typeof AGENT_STATES)[number];

/** Orders two urgencies so that the more urgent one sorts first. */
export function compareUrgency(a: Urgency, b: Urgency): number {
  return URGENCIES.indexOf(a) - URGENCIES.indexOf(b);
}

/** The more urgent of two urgencies. */
export function mostUrgent(a: Urgency, b: Urgency): Urgency {
  return compareUrgency(a, b) <= 0 ? a : b;
}

/**
 * The state of several checks taken together: one failure fails the set, and
 * otherwise anything still running keeps the set running.
 */
export function combineCheckStates(states: readonly CheckState[]): CheckState {
  for (const state of CHECK_STATES) {
    if (states.includes(state)) return state;
  }
  return 'none';
}
