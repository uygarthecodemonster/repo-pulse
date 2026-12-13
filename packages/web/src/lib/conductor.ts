import { CONDUCTOR_CONTRACT, type ConductorState, type ConductorStatus } from '@repo-pulse/shared';
import type { GlyphKind } from '../ui/glyph';
import { plural } from './time';

/*
 * How repo-pulse stands with Conductor, in words. They are said in one
 * place: a muted line in the header while something is in the way, and the
 * whole story on the settings page. Conductor not running is a normal state,
 * so none of it is said as an error.
 */

export interface ConductorWords {
  /** Beside the sync time in the header, or null when there is nothing to say there. */
  header: string | null;
  /** On the settings page. */
  glyph: GlyphKind;
  text: string;
  /** What it means and what happens next, one sentence or two. */
  detail: string;
}

/** Every state, in words. */
export const CONDUCTOR_WORDS: Record<ConductorState, ConductorWords> = {
  off: {
    header: null,
    glyph: 'none',
    text: 'Off',
    detail:
      'Nothing is read. To follow its missions here, see docs/conductor.md and set url under [conductor] to its address on this machine.',
  },
  // Said in the header's hover text only: on screen it would flicker at every start.
  connecting: {
    header: null,
    glyph: 'wait',
    text: 'Connecting',
    detail: 'Conductor has not been read yet. It is read every 15 seconds.',
  },
  connected: {
    header: null,
    glyph: 'ok',
    text: 'Connected',
    detail:
      'Its missions, and what waits for you, are read every 15 seconds. repo-pulse only reads: you answer and act in Conductor.',
  },
  'not-running': {
    header: 'Conductor not connected',
    glyph: 'none',
    text: 'Not connected',
    detail:
      'Nothing answers at its address, which is fine while Conductor is not running. It is tried again every 15 seconds; until then its missions are shown as last known.',
  },
  'no-api': {
    header: 'Conductor has no status API yet',
    glyph: 'none',
    text: 'No status API yet',
    detail:
      'Conductor answered, but this version of it has no status API to read. Its missions show up here once it has one.',
  },
  'no-token': {
    header: 'Conductor needs a read token',
    glyph: 'warn',
    text: 'Needs a read token',
    detail: 'Conductor asks for a read token, and none was found.',
  },
  rejected: {
    header: 'Conductor refused the read token',
    glyph: 'warn',
    text: 'Refused the read token',
    detail:
      'The read token is not the one Conductor expects. Put the right one where this one was found; it is looked for again every 10 minutes.',
  },
  mismatch: {
    header: 'Conductor speaks a different contract',
    glyph: 'warn',
    text: 'Speaks a different contract',
    detail: 'Nothing is read from it until both speak the same one.',
  },
  unexpected: {
    header: "Conductor's answer was not understood",
    glyph: 'warn',
    text: 'Answer not understood',
    detail:
      'Conductor answered something repo-pulse could not read. It is tried again every 15 seconds.',
  },
};

/** Which contract each side speaks, and which one to update: "repo-pulse speaks contract 1; this Conductor speaks 2." */
export function contractWords(theirs: number | null): string {
  if (theirs === null) {
    return `repo-pulse speaks contract ${CONDUCTOR_CONTRACT}; this Conductor speaks another.`;
  }
  const update = theirs > CONDUCTOR_CONTRACT ? 'Update repo-pulse.' : 'Update Conductor.';
  return `repo-pulse speaks contract ${CONDUCTOR_CONTRACT}; this Conductor speaks ${theirs}. ${update}`;
}

/**
 * Swarm files that speak another contract, which are not read: "2 swarm
 * files speak contract 2; repo-pulse speaks 1. They are ignored." A calm
 * fact, like the sessions marked with another contract: Conductor itself
 * may well speak ours.
 */
export function swarmFileWords({
  foreignManifests: files,
  manifestContract: theirs,
}: Pick<ConductorStatus, 'foreignManifests' | 'manifestContract'>): string {
  const one = files === 1;
  const spoken =
    theirs === null ? (one ? 'another contract' : 'other contracts') : `contract ${theirs}`;
  return `${plural(files, 'swarm file')} ${one ? 'speaks' : 'speak'} ${spoken}; repo-pulse speaks ${CONDUCTOR_CONTRACT}. ${one ? 'It is' : 'They are'} ignored.`;
}

/** What a state means, with the contracts named on a mismatch. */
export function conductorMeaning({
  state,
  theirContract,
}: Pick<ConductorStatus, 'state' | 'theirContract'>): string {
  const { detail } = CONDUCTOR_WORDS[state];
  return state === 'mismatch' ? `${contractWords(theirContract)} ${detail}` : detail;
}
