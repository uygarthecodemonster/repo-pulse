import type { Action, Issue, PullRequest, TrackedClone } from '@repo-pulse/shared';
import type { ReactNode } from 'react';
import { plural } from '../lib/time';
import { ActionButton } from '../ui/action-button';
import { Age } from '../ui/age';
import { Glyph } from '../ui/glyph';
import { cloneWords, standingOf, type BranchRow, type Person } from './logic';

export interface BlockProps {
  /** The id of the heading, which names the block. */
  id: string;
  title: string;
  count?: number;
  /** What sits at the far end of the heading, such as a link to the full list. */
  aside?: ReactNode;
  children: ReactNode;
}

/** A titled list or table about one side of a repository. */
export function Block({ id, title, count, aside, children }: BlockProps) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <header className="flex min-h-8 items-center gap-2 border-b border-line px-2">
        <h2 id={id} className="text-md font-semibold">
          {title}
        </h2>
        {count !== undefined && count > 0 && <span className="text-sm text-muted">{count}</span>}
        {aside !== undefined && <span className="ml-auto text-sm">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

/** Why a block has nothing in it, and what would appear. */
export function Nothing({ children }: { children: ReactNode }) {
  return <p className="px-2 py-3 text-sm text-muted">{children}</p>;
}

/** A link out to GitHub, for the far end of a block's heading. */
export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-muted hover:text-fg hover:underline"
    >
      {children}
    </a>
  );
}

const ROW = 'flex min-h-10 items-center gap-3 border-b border-line-subtle px-2 py-1.5';

function Title({ number, title, url }: { number: number; title: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="block truncate hover:underline"
    >
      <span className="text-muted">#{number}</span> {title}
    </a>
  );
}

export function PullRequests({ items, now }: { items: readonly PullRequest[]; now: Date }) {
  if (items.length === 0) return <Nothing>No open pull request here involves you.</Nothing>;
  return (
    <ul>
      {items.map((pr) => {
        const standing = standingOf(pr);
        return (
          <li key={pr.id} className={ROW}>
            <Glyph kind={standing.glyph} />
            <div className="min-w-0 flex-1">
              <Title number={pr.number} title={pr.title} url={pr.url} />
              <p className="truncate text-sm text-muted">
                <span
                  className={
                    standing.glyph === 'fail' || standing.glyph === 'warn'
                      ? 'font-medium text-fg'
                      : undefined
                  }
                >
                  {standing.text}
                </span>
                {' · '}
                {pr.author}
                {' · '}
                <span className="mono">{pr.headRef}</span>
              </p>
            </div>
            <span
              className="flex-none text-sm text-muted max-sm:hidden"
              title={plural(pr.changedFiles, 'file')}
            >
              +{pr.additions.toLocaleString('en')} −{pr.deletions.toLocaleString('en')}
            </span>
            <Age at={pr.updatedAt} now={now} className="min-w-[30px] text-right" />
          </li>
        );
      })}
    </ul>
  );
}

export function Issues({ items, now }: { items: readonly Issue[]; now: Date }) {
  if (items.length === 0) return <Nothing>No open issue here involves you.</Nothing>;
  return (
    <ul>
      {items.map((issue) => (
        <li key={issue.id} className={ROW}>
          <div className="min-w-0 flex-1">
            <Title number={issue.number} title={issue.title} url={issue.url} />
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
              <span>{issue.author}</span>
              {issue.labels.map((label) => (
                <span key={label.name} className="inline-flex items-center gap-1">
                  {/* A label keeps its colour as a small swatch; the name carries the meaning. */}
                  <span
                    aria-hidden
                    className="size-2 rounded-full border border-line"
                    style={{ backgroundColor: `#${label.color}` }}
                  />
                  {label.name}
                </span>
              ))}
            </p>
          </div>
          {issue.commentCount > 0 && (
            <span className="flex-none text-sm text-muted max-sm:hidden">
              {plural(issue.commentCount, 'comment')}
            </span>
          )}
          <Age at={issue.updatedAt} now={now} className="min-w-[30px] text-right" />
        </li>
      ))}
    </ul>
  );
}

const editor = (path: string): Action => ({
  label: 'Open in editor',
  method: 'editor',
  target: `vscode://file/${encodeURI(path.replaceAll('\\', '/'))}`,
});

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{name}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** One clone on this machine: where it is, what branch it is on, and what in it is not saved anywhere else. */
function Clone({ clone, now }: { clone: TrackedClone; now: Date }) {
  const words = cloneWords(clone);
  return (
    <li className="border-b border-line-subtle px-2 py-3">
      <p className="mb-2 truncate text-sm" title={clone.path}>
        <span className="mono">{clone.path}</span>
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <Fact name="Branch">
          {clone.branch === null ? 'Detached' : <span className="mono">{clone.branch}</span>}
          {clone.upstream === null ? (
            <span className="text-muted"> · no upstream</span>
          ) : (
            <span className="text-muted">
              {' '}
              → <span className="mono">{clone.upstream}</span>
            </span>
          )}
        </Fact>
        <Fact name="Working tree">
          {words.length === 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <Glyph kind="ok" size={14} />
              {clone.unpushedBranches.length === 0 ? 'Clean and pushed' : 'Nothing uncommitted'}
            </span>
          ) : (
            <span className="font-medium text-warn-fg">{words.join(', ')}</span>
          )}
        </Fact>
        {clone.unpushedBranches.length > 0 && (
          <Fact name="Only here">
            {clone.unpushedBranches.map((name, index) => (
              <span key={name} className="font-medium text-warn-fg">
                {index > 0 && ', '}
                <span className="mono">{name}</span>
              </span>
            ))}
          </Fact>
        )}
        {!clone.hasRemote && <Fact name="Remote">None. Nothing here is backed up.</Fact>}
        {clone.lastCommitAt !== null && (
          <Fact name="Last commit">
            <Age at={clone.lastCommitAt} now={now} className="text-sm" />{' '}
            <span className="text-muted">ago</span>
          </Fact>
        )}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton action={editor(clone.path)} />
        <ActionButton
          action={{ label: 'Copy path', method: 'copy', target: clone.path }}
          variant="quiet"
        />
      </div>
    </li>
  );
}

export function Clones({ clones, now }: { clones: readonly TrackedClone[]; now: Date }) {
  if (clones.length === 0) {
    return (
      <Nothing>No clone of this repository was found in the folders that are scanned.</Nothing>
    );
  }
  return (
    <ul>
      {clones.map((clone) => (
        <Clone key={clone.path} clone={clone} now={now} />
      ))}
    </ul>
  );
}

export function Branches({ branches }: { branches: readonly BranchRow[] }) {
  if (branches.length === 0) {
    return <Nothing>No branch is checked out on this machine and no pull request is open.</Nothing>;
  }
  return (
    <ul>
      {branches.map((branch) => {
        const facts = [
          branch.checkedOut && 'checked out',
          branch.localOnly && 'only on this machine',
        ].filter((fact) => fact !== false);
        return (
          <li key={branch.name} className={`${ROW} min-h-9 text-sm`}>
            <span className="min-w-0 flex-1 truncate">
              <span className="mono">{branch.name}</span>
            </span>
            {facts.length > 0 && (
              <span
                className={
                  branch.localOnly ? 'flex-none font-medium text-warn-fg' : 'flex-none text-muted'
                }
              >
                {facts.join(', ')}
              </span>
            )}
            {branch.pullRequest !== null && (
              <a
                href={branch.pullRequest.url}
                target="_blank"
                rel="noopener noreferrer"
                title={branch.pullRequest.title}
                className="flex-none text-muted hover:text-fg hover:underline"
              >
                #{branch.pullRequest.number}
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function People({ people, now }: { people: readonly Person[]; now: Date }) {
  if (people.length === 0) return <Nothing>Nothing has happened here lately.</Nothing>;
  const top = Math.max(...people.map((person) => person.count));
  return (
    <ul>
      {people.slice(0, 8).map((person) => (
        <li key={person.login} className={`${ROW} min-h-9 text-sm`}>
          <span className="w-[40%] flex-none truncate font-medium">{person.login}</span>
          {/* The bar is the count, drawn: its length is the share of the busiest person's. */}
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-hidden
              className="h-1.5 min-w-0.5 rounded-full bg-series-other"
              style={{ width: `${(person.count / top) * 70}%` }}
            />
            <span className="text-muted">{person.count}</span>
          </span>
          <Age at={person.lastAt} now={now} className="min-w-[30px] text-right" />
        </li>
      ))}
    </ul>
  );
}
