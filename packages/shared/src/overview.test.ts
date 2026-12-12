import { describe, expect, it } from 'vitest';
import { countByUrgency } from './overview.js';

describe('countByUrgency', () => {
  it('counts each level, including the ones with nothing in them', () => {
    const needs = [{ urgency: 'now' }, { urgency: 'soon' }, { urgency: 'soon' }] as const;
    expect(countByUrgency(needs)).toEqual({ now: 1, soon: 2, later: 0 });
  });

  it('is all zeroes when nothing needs the user', () => {
    expect(countByUrgency([])).toEqual({ now: 0, soon: 0, later: 0 });
  });
});
