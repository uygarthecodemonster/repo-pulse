import type { ConductorStatus, CredentialStore } from '@repo-pulse/shared';
import { CONDUCTOR_WORDS, conductorMeaning, swarmFileWords } from '../lib/conductor';
import { useNow } from '../lib/now';
import { ageWords, plural } from '../lib/time';
import { ActionButton } from '../ui/action-button';
import { Glyph } from '../ui/glyph';
import { conductorStoreCommand, conductorTokenWords } from './logic';

/**
 * How Conductor stands, said in full: the one place besides a muted line in
 * the header. The read token is never shown and could not be: the page is
 * never given it, only where it was found. The store command is the one of
 * the server's system, which is not always the browser's.
 */
export function ConductorState({
  conductor,
  store,
}: {
  conductor: ConductorStatus;
  store: CredentialStore | null;
}) {
  const now = useNow();
  const words = CONDUCTOR_WORDS[conductor.state];
  const token = conductorTokenWords(conductor, store);
  const command = conductorStoreCommand(conductor, store);
  return (
    <>
      <p className="flex items-center gap-2">
        <Glyph kind={words.glyph} />
        <span className="font-medium">{words.text}</span>
      </p>
      <p className="text-sm text-muted">{conductorMeaning(conductor)}</p>
      {conductor.url !== null && (
        <p className="text-sm text-muted break-all">
          At <span className="mono">{conductor.url}</span>
        </p>
      )}
      {conductor.readAt !== null && (
        <p className="text-sm text-muted">Last read {ageWords(conductor.readAt, now)}.</p>
      )}
      {token !== null && <p className="text-sm text-muted">{token}</p>}
      {conductor.foreignMarks > 0 && (
        <p className="text-sm text-muted">
          Ignored {plural(conductor.foreignMarks, 'session')} marked with another contract.
        </p>
      )}
      {conductor.foreignManifests > 0 && (
        <p className="text-sm text-muted">{swarmFileWords(conductor)}</p>
      )}
      {command !== null && (
        <div className="mt-2">
          <ActionButton action={{ label: 'Copy store command', method: 'copy', target: command }} />
        </div>
      )}
    </>
  );
}
