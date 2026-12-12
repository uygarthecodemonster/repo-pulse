import type { CloneFindings, Preflight, TrackedClone } from '@repo-pulse/shared';
import { ActionButton } from '../ui/action-button';
import { Age } from '../ui/age';
import { Glyph } from '../ui/glyph';
import { Block, Nothing } from './blocks';
import { byFile, findingHref, findingsWords, SEVERITY_GLYPH } from './logic';

/** How git-preflight is installed, for the hint where it is missing. */
export const INSTALL_PREFLIGHT = 'pipx install git-preflight';

/** What preflight found in one clone, file by file, each finding with the way to its line. */
function Check({ check, named, now }: { check: CloneFindings; named: boolean; now: Date }) {
  return (
    <li className="border-b border-line-subtle px-2 py-3">
      {named && (
        <p className="mono mb-2 truncate text-sm text-muted" title={check.clone}>
          {check.clone}
        </p>
      )}
      {!check.ok ? (
        <p className="flex items-center gap-1.5 text-sm">
          <Glyph kind="warn" size={14} />
          preflight could not check this folder.
        </p>
      ) : check.findings.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm">
          <Glyph kind="ok" size={14} />
          Nothing found in the uncommitted changes.
        </p>
      ) : (
        <>
          <p
            className={
              check.findings.some((finding) => finding.secret)
                ? 'mb-2 text-sm font-medium text-fail-fg'
                : 'mb-2 text-sm font-medium'
            }
          >
            {findingsWords(check.findings)} in the uncommitted changes
          </p>
          <ul className="space-y-3">
            {byFile(check.findings).map((file) => (
              <li key={file.path}>
                <p className="mono truncate text-sm" title={file.path}>
                  {file.path}
                </p>
                <ul>
                  {file.findings.map((finding, index) => (
                    <li
                      key={`${finding.rule}:${String(finding.line)}:${String(index)}`}
                      className="flex items-start gap-2 py-1 text-sm"
                    >
                      <Glyph
                        kind={SEVERITY_GLYPH[finding.severity]}
                        size={14}
                        label={finding.severity}
                        className="mt-0.5 flex-none"
                      />
                      <div className="min-w-0 flex-1">
                        <p>
                          {finding.secret && (
                            <span className="font-medium text-fail-fg">Secret: </span>
                          )}
                          {finding.message}
                        </p>
                        {finding.fix !== null && <p className="text-muted">{finding.fix}</p>}
                      </div>
                      <a
                        href={findingHref(check.clone, finding)}
                        className="flex-none text-muted hover:text-fg hover:underline"
                        aria-label={
                          finding.line === null
                            ? `Open ${finding.path} in the editor`
                            : `Open ${finding.path} at line ${String(finding.line)} in the editor`
                        }
                      >
                        {finding.line === null ? 'open' : `line ${String(finding.line)}`}
                      </a>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-2 text-sm text-muted">
        Checked <Age at={check.checkedAt} now={now} className="text-sm" /> ago
      </p>
    </li>
  );
}

export interface FindingsProps {
  preflight: Preflight;
  /** The clones of the repository, to say whether there is anything to check. */
  clones: readonly TrackedClone[];
  now: Date;
}

/**
 * What git-preflight found in the uncommitted work of a repository's
 * clones, before any of it is committed. Where preflight is missing the
 * block says so and how to get it; nothing else on the page depends on it.
 */
export function Findings({ preflight, clones, now }: FindingsProps) {
  const checks = preflight.clones;
  const count = checks.reduce((sum, check) => sum + check.findings.length, 0);
  const dirty = clones.some((clone) => clone.changed > 0 || clone.staged > 0);
  return (
    <Block
      id="block-findings"
      title="Before you commit"
      count={count}
      aside={
        preflight.state === 'ready' ? (
          <span className="text-muted">
            preflight{preflight.version === null ? '' : ` ${preflight.version}`}
          </span>
        ) : undefined
      }
    >
      {preflight.state === 'not-installed' ? (
        <div className="px-2 py-3 text-sm">
          <p className="text-muted">
            preflight is not installed, so uncommitted work is not checked for secrets and
            leftovers.
          </p>
          <p className="mt-2">
            <ActionButton
              action={{
                label: 'Copy the command that installs preflight',
                method: 'copy',
                target: INSTALL_PREFLIGHT,
              }}
            />
          </p>
        </div>
      ) : preflight.state === 'off' ? (
        <Nothing>
          Checking uncommitted work with preflight is turned off in the configuration.
        </Nothing>
      ) : preflight.state === 'unknown' ? (
        <Nothing>preflight has not been looked for yet.</Nothing>
      ) : checks.length === 0 ? (
        <Nothing>
          {dirty
            ? 'The uncommitted changes here are waiting for their turn to be checked.'
            : 'Nothing uncommitted to check.'}
        </Nothing>
      ) : (
        <ul>
          {checks.map((check) => (
            <Check key={check.clone} check={check} named={clones.length > 1} now={now} />
          ))}
        </ul>
      )}
    </Block>
  );
}
