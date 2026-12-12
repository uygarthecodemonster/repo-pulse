import { useState } from 'react';

const NONE: ReadonlySet<string> = new Set();

interface Arrivals {
  /** The list as it was last seen, to tell when it changes. */
  joined: string;
  known: ReadonlySet<string>;
  fresh: ReadonlySet<string>;
}

/**
 * The ids that came into a list the last time it changed while it was on
 * the page. They are tinted for a moment, so that a change is seen without
 * anything moving. What is in the list when it is first shown is not new.
 */
export function useArrivals(ids: readonly string[]): ReadonlySet<string> {
  const joined = ids.join('\n');
  const [state, setState] = useState<Arrivals>(() => ({
    joined,
    known: new Set(ids),
    fresh: NONE,
  }));
  if (joined === state.joined) return state.fresh;
  const fresh = new Set(ids.filter((id) => !state.known.has(id)));
  setState({ joined, known: new Set(ids), fresh });
  return fresh;
}
