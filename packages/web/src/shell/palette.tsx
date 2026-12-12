import {
  ArrowUpRight,
  FolderGit2,
  GitPullRequest,
  Keyboard,
  PanelTop,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '../lib/cn';
import { onMac } from '../lib/keys';
import { usePulls, useRepos } from '../lib/queries';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icons';
import { Kbd } from '../ui/kbd';
import { findJumps, HELP, jumpsOf, type Jump, type JumpKind } from './palette-logic';

const KIND: Record<JumpKind, { icon: LucideIcon; word: string }> = {
  view: { icon: PanelTop, word: 'View' },
  repo: { icon: FolderGit2, word: 'Repository' },
  pull: { icon: GitPullRequest, word: 'Pull request' },
  help: { icon: Keyboard, word: 'Help' },
};

interface BodyProps {
  views: readonly { to: string; label: string }[];
  close: () => void;
  onHelp: () => void;
}

/**
 * The field and the list. It is only on the page while the palette is open, so that is when it reads.
 * The field is the first thing in the dialog, which is where a dialog puts the keyboard when it opens.
 */
function PaletteBody({ views, close, onHelp }: BodyProps) {
  const navigate = useNavigate();
  const repos = useRepos().data?.repos;
  const pulls = usePulls().data?.pulls;
  const [text, setText] = useState('');
  const [index, setIndex] = useState(0);

  const jumps = useMemo(() => jumpsOf(views, repos ?? [], pulls ?? []), [views, repos, pulls]);
  const found = findJumps(jumps, text);
  const active = Math.min(index, found.length - 1);

  const go = (jump: Jump) => {
    close();
    if (jump.to === HELP) onHelp();
    else if (jump.external) window.open(jump.to, '_blank', 'noopener,noreferrer');
    else void navigate(jump.to);
  };
  const move = (to: number) => {
    setIndex(to);
    const id = found[to]?.id;
    if (id !== undefined)
      document.getElementById(`jump-${id}`)?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <>
      <div className="flex h-12 flex-none items-center gap-3 border-b border-line-subtle px-4">
        <Icon icon={Search} className="text-muted" />
        <input
          role="combobox"
          aria-label="Go to a repository, a pull request or a view"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={
            found[active] === undefined ? undefined : `jump-${found[active].id}`
          }
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Go to a repository, a pull request or a view"
          className="h-full min-w-0 flex-1 bg-transparent text-md outline-none placeholder:text-muted"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            const last = found.length - 1;
            if (event.key === 'ArrowDown') move(active >= last ? 0 : active + 1);
            else if (event.key === 'ArrowUp') move(active <= 0 ? last : active - 1);
            else if (event.key === 'Enter' && found[active] !== undefined) go(found[active]);
            else return;
            event.preventDefault();
          }}
        />
      </div>
      <div
        id="palette-list"
        role="listbox"
        aria-label="Places to go"
        className="min-h-0 flex-1 overflow-y-auto p-2"
      >
        {found.map((jump, at) => (
          <button
            key={jump.id}
            id={`jump-${jump.id}`}
            type="button"
            role="option"
            aria-selected={at === active}
            tabIndex={-1}
            className={cn(
              'flex h-10 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-left',
              at === active ? 'bg-selected' : 'hover:bg-hover',
            )}
            onClick={() => {
              go(jump);
            }}
          >
            <Icon icon={KIND[jump.kind].icon} className="flex-none text-muted" />
            <span className={cn('truncate', jump.kind === 'repo' && 'mono')}>{jump.label}</span>
            {jump.detail !== '' && (
              <span className="flex-none text-sm text-muted">{jump.detail}</span>
            )}
            <span className="ml-auto flex flex-none items-center gap-1 text-sm text-muted">
              {KIND[jump.kind].word}
              {jump.external && (
                <>
                  <Icon icon={ArrowUpRight} size={14} />
                  <span className="sr-only">, opens on GitHub</span>
                </>
              )}
            </span>
          </button>
        ))}
        {found.length === 0 && (
          <p className="px-2 py-6 text-muted">
            Nothing is called that. The palette knows every repository, every open pull request that
            involves you, and the views.
          </p>
        )}
      </div>
      <p className="flex flex-none items-center gap-4 border-t border-line-subtle px-4 py-2 text-sm text-muted max-sm:hidden">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Enter</Kbd> to go
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Esc</Kbd> to close
        </span>
      </p>
    </>
  );
}

export interface PaletteProps {
  views: readonly { to: string; label: string }[];
  /** Opens the list of keyboard shortcuts, which the palette also knows. */
  onHelp: () => void;
}

/**
 * The palette: one field that goes to any repository, pull request or view.
 * Ctrl+K, or Cmd+K on a Mac, opens it from anywhere, also from inside a field.
 */
export function Palette({ views, onHelp }: PaletteProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey)
        return;
      // The browser has its own use for this key, the address bar's search.
      event.preventDefault();
      setOpen((now) => !now);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        title="Go to a repository, a pull request or a view"
        aria-keyshortcuts={onMac() ? 'Meta+K' : 'Control+K'}
        className="flex h-8 flex-none cursor-pointer items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-muted transition-colors duration-100 hover:border-line-strong hover:text-fg max-sm:size-8 max-sm:justify-center max-sm:border-transparent max-sm:bg-transparent max-sm:px-0"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Icon icon={Search} />
        {/* The button is named by what is written on it, also where there is no room to write it. */}
        <span className="max-md:sr-only">Go to</span>{' '}
        {/* The key is shown where there is a keyboard to press it on. */}
        <span className="max-sm:hidden">
          <Kbd>{onMac() ? '⌘K' : 'Ctrl K'}</Kbd>
        </span>
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        label="Go to"
      >
        <PaletteBody
          views={views}
          close={() => {
            setOpen(false);
          }}
          onHelp={onHelp}
        />
      </Dialog>
    </>
  );
}
