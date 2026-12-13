import type { RepoRow } from '@repo-pulse/shared';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { asideWords } from '../lib/aside';
import { cn } from '../lib/cn';
import { plain, useKeys } from '../lib/keys';
import { useNow } from '../lib/now';
import { useRepos } from '../lib/queries';
import { plural } from '../lib/time';
import { ActionButton } from '../ui/action-button';
import { Age } from '../ui/age';
import { Button } from '../ui/button';
import { Icon } from '../ui/icons';
import { Kbd } from '../ui/kbd';
import {
  applyView,
  FILTER_LABEL,
  filterCounts,
  localWords,
  nextSort,
  readView,
  REPO_FILTERS,
  toggleFilter,
  writeView,
  type RepoView,
  type SortKey,
} from './logic';
import { CiMark, HealthMark, NeedsPill, RepoName, repoPath, Spark } from './marks';

interface Column {
  label: string;
  sort?: SortKey;
  /** Numbers are set against the right edge, so their digits line up. */
  numeric?: boolean;
  /** Left out when the page is narrow, least important first. */
  hide?: 'md' | 'sm';
}

const COLUMNS: Column[] = [
  { label: 'Repository', sort: 'name' },
  { label: 'Health', sort: 'health' },
  { label: 'Twelve weeks', sort: 'activity', hide: 'md' },
  { label: 'Pull requests', sort: 'prs', numeric: true, hide: 'sm' },
  { label: 'Issues', sort: 'issues', numeric: true, hide: 'sm' },
  { label: 'CI', hide: 'sm' },
  { label: 'On this machine', hide: 'md' },
  { label: 'Last activity', sort: 'last', numeric: true, hide: 'sm' },
  { label: 'Next step', numeric: true },
];

const HIDE = { md: 'max-md:hidden', sm: 'max-sm:hidden' } as const;
const cell = (column: Column | undefined, className?: string) =>
  cn(
    'h-11 px-3 first:pl-2 last:pr-2',
    column?.numeric && 'text-right',
    column?.hide && HIDE[column.hide],
    className,
  );

/** A count in a table: nothing at all for zero, so the numbers that are there stand out. */
const count = (value: number) =>
  value === 0 ? <span className="sr-only">None</span> : value.toLocaleString('en');

function Row({ row, selected, now }: { row: RepoRow; selected: boolean; now: Date }) {
  const local = row.local === null ? [] : localWords(row.local);
  return (
    <tr
      data-repo={row.id}
      data-selected={selected}
      className="border-b border-line-subtle hover:bg-hover data-[selected=true]:bg-selected"
    >
      <td className={cell(COLUMNS[0], 'w-[31%] max-w-0 max-sm:w-full')}>
        <span className="flex items-center gap-2">
          <NeedsPill count={row.needs} urgency={row.urgency} />
          <Link to={repoPath(row.id)} className="min-w-0 font-semibold hover:underline">
            <RepoName row={row} />
          </Link>
        </span>
      </td>
      <td className={cell(COLUMNS[1], 'w-[18%] max-w-0 max-sm:w-auto max-sm:max-w-none')}>
        <HealthMark health={row.health} />
      </td>
      <td className={cell(COLUMNS[2])}>
        <Spark weeks={row.activity} />
      </td>
      <td className={cell(COLUMNS[3])}>{count(row.openPullRequests)}</td>
      <td className={cell(COLUMNS[4])}>{count(row.openIssues)}</td>
      <td className={cell(COLUMNS[5])}>
        <CiMark ci={row.ci} />
      </td>
      <td className={cell(COLUMNS[6], 'max-w-0 w-[15%]')}>
        {row.local !== null && (
          <span className="block truncate text-sm" title={row.local.path}>
            <span className="mono">{row.local.branch ?? 'detached'}</span>
            {local.length > 0 && (
              <span className="ml-2 font-medium text-warn-fg">{local.join(', ')}</span>
            )}
          </span>
        )}
      </td>
      <td className={cell(COLUMNS[7])}>
        {row.lastActivityAt !== null && <Age at={row.lastActivityAt} now={now} />}
      </td>
      <td className={cell(COLUMNS[8], 'text-right')}>
        {row.aside !== null && (
          <span className="text-sm whitespace-nowrap text-muted">
            {asideWords(row.aside.until)}
          </span>
        )}
        {row.action !== null && (
          <span className="ml-2 inline-flex">
            <ActionButton action={row.action} compact />
          </span>
        )}
      </td>
    </tr>
  );
}

function Head({ view, onSort }: { view: RepoView; onSort: (key: SortKey) => void }) {
  return (
    <thead>
      <tr className="border-b border-line text-left text-sm text-muted">
        {COLUMNS.map((column) => {
          const sorted = column.sort !== undefined && view.sort === column.sort;
          const key = column.sort;
          return (
            <th
              key={column.label}
              scope="col"
              aria-sort={
                !sorted ? undefined : view.direction === 'asc' ? 'ascending' : 'descending'
              }
              className={cell(column, 'h-9 font-medium whitespace-nowrap')}
            >
              {key === undefined ? (
                column.label
              ) : (
                <button
                  type="button"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-sm hover:text-fg',
                    sorted && 'text-fg',
                  )}
                  onClick={() => {
                    onSort(key);
                  }}
                >
                  {column.label}
                  {sorted && (
                    <Icon icon={view.direction === 'asc' ? ArrowUp : ArrowDown} size={12} />
                  )}
                </button>
              )}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

/** The shape of the table before its first rows. Shown once, never for a refresh. */
function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the repositories" className="grid gap-px">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="h-11 border-b border-line-subtle" />
      ))}
    </div>
  );
}

function Message({ children }: { children: ReactNode }) {
  return <p className="py-12 text-muted">{children}</p>;
}

/**
 * Every repository as a row of a table, because rows can be compared down a
 * column. What needs the user comes first, then the lowest health. The
 * filter text, the fixed filters and the order are in the address.
 */
export function ReposPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // The address follows what is typed a moment later, so while the field has the keyboard, the field is the truth.
  const [typed, setTyped] = useState<string | null>(null);
  const inAddress = readView(params);
  const view = typed === null ? inAddress : { ...inAddress, text: typed };
  const repos = useRepos();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  const all = repos.data?.repos;
  const rows = all === undefined ? [] : applyView(all, view);
  const selected = rows.some((row) => row.id === chosen) ? chosen : null;
  const set = (next: RepoView) => {
    setParams(writeView(next), { replace: true });
  };

  useKeys((event) => {
    if (!plain(event)) return false;
    if (event.key === '/') {
      input.current?.focus();
      return true;
    }
    if (event.key === 'j' || event.key === 'k') {
      const index = rows.findIndex((row) => row.id === selected);
      const next =
        rows[Math.min(rows.length - 1, Math.max(0, index + (event.key === 'j' ? 1 : -1)))];
      if (next === undefined) return false;
      setChosen(next.id);
      document
        .querySelector(`[data-repo="${CSS.escape(next.id)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
      return true;
    }
    const onControl = event.target instanceof Element && event.target.closest('a, button') !== null;
    if (event.key === 'Enter' && !onControl && selected !== null) {
      void navigate(repoPath(selected));
      return true;
    }
    return false;
  });

  const counts = all === undefined ? null : filterCounts(all);
  const filtering = view.text !== '' || view.filters.length > 0;

  return (
    <>
      <header className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-[-0.01em]">Repositories</h1>
          <p className="text-sm text-muted">
            {all === undefined
              ? 'Reading the cache'
              : filtering
                ? `${rows.length} of ${plural(all.length, 'repository', 'repositories')}`
                : `${plural(all.length, 'repository', 'repositories')}, ${counts?.needs ?? 0} with something that needs you`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* The field has no outline of its own: its box wears the ring while the keyboard is in it. */}
          <div className="flex h-8 w-64 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm focus-within:border-line-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent max-sm:w-full">
            <Icon icon={Search} size={14} className="text-muted" />
            <input
              ref={input}
              type="search"
              aria-label="Filter by name or language"
              value={view.text}
              placeholder="Filter by name or language"
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
              onChange={(event) => {
                setTyped(event.target.value);
                set({ ...view, text: event.target.value });
              }}
              onBlur={() => {
                setTyped(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') event.currentTarget.blur();
              }}
            />
            <span className="max-sm:hidden" aria-hidden>
              <Kbd>/</Kbd>
            </span>
          </div>
          {REPO_FILTERS.map((filter) => {
            const on = view.filters.includes(filter);
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={on}
                className={cn(
                  'flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-sm transition-colors duration-100',
                  on
                    ? 'border-fg bg-selected font-medium text-fg'
                    : 'border-line text-muted hover:border-line-strong hover:text-fg',
                )}
                onClick={() => {
                  set(toggleFilter(view, filter));
                }}
              >
                {FILTER_LABEL[filter]}
                {counts !== null && <span className="text-xs">{counts[filter]}</span>}
              </button>
            );
          })}
        </div>
      </header>

      {all === undefined ? (
        repos.isError ? (
          <Message>
            repo-pulse is not answering. This page fills in by itself when it is back.
          </Message>
        ) : (
          <Skeleton />
        )
      ) : all.length === 0 ? (
        <Message>
          No repositories yet. They appear here after the first sync, and clones appear once the
          folders listed under Settings have been scanned.
        </Message>
      ) : rows.length === 0 ? (
        <div className="grid justify-items-start gap-2 py-12">
          <p className="text-muted">No repository matches this filter.</p>
          <Button
            onClick={() => {
              set({ ...view, text: '', filters: [] });
            }}
          >
            Clear the filter
          </Button>
        </div>
      ) : (
        <table className="w-full table-auto border-collapse">
          <Head
            view={view}
            onSort={(key) => {
              set(nextSort(view, key));
            }}
          />
          <tbody>
            {rows.map((row) => (
              <Row key={row.id} row={row} selected={row.id === selected} now={now} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
