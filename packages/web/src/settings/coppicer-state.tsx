import type { CoppicerStatus, CredentialStore } from '@repo-pulse/shared';
import { COPPICER_WORDS, coppicerMeaning, swarmFileWords } from '../lib/coppicer';
import { useNow } from '../lib/now';
import { ageWords, plural } from '../lib/time';
import { ActionButton } from '../ui/action-button';
import { Glyph } from '../ui/glyph';
import { coppicerStoreCommand, coppicerTokenWords } from './logic';

/**
 * How Coppicer stands, said in full: the one place besides a muted line in
 * the header. The read token is never shown and could not be: the page is
 * never given it, only where it was found. The store command is the one of
 * the server's system, which is not always the browser's.
 */
export function CoppicerState({
  coppicer,
  store,
}: {
  coppicer: CoppicerStatus;
  store: CredentialStore | null;
}) {
  const now = useNow();
  const words = COPPICER_WORDS[coppicer.state];
  const token = coppicerTokenWords(coppicer, store);
  const command = coppicerStoreCommand(coppicer, store);
  return (
    <>
      <p className="flex items-center gap-2">
        <Glyph kind={words.glyph} />
        <span className="font-medium">{words.text}</span>
      </p>
      <p className="text-sm text-muted">{coppicerMeaning(coppicer)}</p>
      {coppicer.url !== null && (
        <p className="text-sm text-muted break-all">
          At <span className="mono">{coppicer.url}</span>
        </p>
      )}
      {coppicer.readAt !== null && (
        <p className="text-sm text-muted">Last read {ageWords(coppicer.readAt, now)}.</p>
      )}
      {token !== null && <p className="text-sm text-muted">{token}</p>}
      {coppicer.foreignMarks > 0 && (
        <p className="text-sm text-muted">
          Ignored {plural(coppicer.foreignMarks, 'session')} marked with another contract.
        </p>
      )}
      {coppicer.foreignManifests > 0 && (
        <p className="text-sm text-muted">{swarmFileWords(coppicer)}</p>
      )}
      {command !== null && (
        <div className="mt-2">
          <ActionButton action={{ label: 'Copy store command', method: 'copy', target: command }} />
        </div>
      )}
    </>
  );
}
