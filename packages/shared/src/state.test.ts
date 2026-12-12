import { describe, expect, it } from 'vitest';
import {
  combineCheckStates,
  compareUrgency,
  mostUrgent,
  URGENCIES,
  type Urgency,
} from './state.js';

describe('compareUrgency', () => {
  it('sorts the most urgent first', () => {
    const shuffled: Urgency[] = ['later', 'now', 'soon'];
    expect(shuffled.sort(compareUrgency)).toEqual(['now', 'soon', 'later']);
  });

  it('treats equal urgencies as equal', () => {
    for (const urgency of URGENCIES) expect(compareUrgency(urgency, urgency)).toBe(0);
  });
});

describe('mostUrgent', () => {
  it('picks the more urgent of two, in either order', () => {
    expect(mostUrgent('soon', 'now')).toBe('now');
    expect(mostUrgent('now', 'soon')).toBe('now');
    expect(mostUrgent('later', 'later')).toBe('later');
  });
});

describe('combineCheckStates', () => {
  it('fails when any check fails, even while others run', () => {
    expect(combineCheckStates(['passing', 'running', 'failing'])).toBe('failing');
  });

  it('is running while anything runs and nothing has failed', () => {
    expect(combineCheckStates(['passing', 'running'])).toBe('running');
  });

  it('passes when everything that reported has passed', () => {
    expect(combineCheckStates(['passing', 'none', 'passing'])).toBe('passing');
  });

  it('reports nothing for no checks', () => {
    expect(combineCheckStates([])).toBe('none');
    expect(combineCheckStates(['none'])).toBe('none');
  });
});
