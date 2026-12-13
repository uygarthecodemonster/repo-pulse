import { X } from 'lucide-react';
import { Fragment, useRef } from 'react';
import { useNavigate } from 'react-router';
import { onMac, plain, useKeys } from '../lib/keys';
import { IconButton } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Kbd } from '../ui/kbd';

export interface KeyedView {
  to: string;
  label: string;
  /** The key that goes to it after G. */
  goKey: string;
}

interface Shortcut {
  /** The keys, pressed one after the other. Keys held together are one entry, such as "Ctrl K". */
  keys: string[];
  /** Two keys that do opposite things are joined by "and", keys pressed in turn by "then". */
  join?: 'then' | 'and';
  does: string;
}

/** Every shortcut, grouped by where it works. */
export function shortcutGroups(
  views: readonly KeyedView[],
  mac: boolean,
): { where: string; shortcuts: Shortcut[] }[] {
  return [
    {
      where: 'Everywhere',
      shortcuts: [
        { keys: [mac ? '⌘K' : 'Ctrl K'], does: 'Go to a repository, a pull request or a view' },
        ...views.map((view) => ({
          keys: ['G', view.goKey.toUpperCase()],
          join: 'then' as const,
          does: `Go to ${view.label}`,
        })),
        { keys: ['?'], does: 'Show this list' },
        { keys: ['Esc'], does: 'Close a list like this one' },
      ],
    },
    {
      where: 'Overview and a repository’s page',
      shortcuts: [
        { keys: ['J', 'K'], join: 'and', does: 'Move down and up through what needs you' },
        { keys: ['Enter'], does: 'Take the next step of the selected item' },
        { keys: ['Esc'], does: 'Show every repository again, on the overview' },
      ],
    },
    {
      where: 'Repositories',
      shortcuts: [
        { keys: ['/'], does: 'Filter by name or language' },
        { keys: ['J', 'K'], join: 'and', does: 'Move down and up through the table' },
        { keys: ['Enter'], does: 'Open the selected repository' },
      ],
    },
  ];
}

/** How long after G its second key still counts. */
const SECOND_KEY_MS = 1500;

/** The keys that work on every view: `?` for the list of shortcuts, and G then a letter to go to a view. */
export function useShellKeys(views: readonly KeyedView[], onHelp: () => void): void {
  const navigate = useNavigate();
  const pressedG = useRef<number | null>(null);
  useKeys((event) => {
    if (!plain(event)) return false;
    if (event.key === '?') {
      onHelp();
      return true;
    }
    const since = pressedG.current;
    pressedG.current = null;
    if (since !== null && event.timeStamp - since < SECOND_KEY_MS) {
      const view = views.find((entry) => entry.goKey === event.key);
      if (view === undefined) return false;
      void navigate(view.to);
      return true;
    }
    if (event.key === 'g') {
      pressedG.current = event.timeStamp;
      return true;
    }
    return false;
  });
}

export interface ShortcutListProps {
  views: readonly KeyedView[];
  open: boolean;
  onClose: () => void;
}

/** The list of keyboard shortcuts, behind `?`. Each group is named by where its keys work. */
export function ShortcutList({ views, open, onClose }: ShortcutListProps) {
  return (
    <Dialog open={open} onClose={onClose} label="Keyboard shortcuts">
      <header className="flex h-12 flex-none items-center justify-between border-b border-line-subtle pr-2 pl-4">
        <h2 className="text-md font-semibold">Keyboard shortcuts</h2>
        <IconButton icon={X} label="Close the list" onClick={onClose} />
      </header>
      {/* The list is longer than a small window: it takes the focus, so the arrow keys scroll it. */}
      <div
        role="group"
        aria-label="Every shortcut"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls has to be reachable by keyboard
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        {shortcutGroups(views, onMac()).map((group) => (
          <section key={group.where} aria-label={group.where}>
            <h3 className="pt-4 pb-1 text-sm font-semibold">{group.where}</h3>
            <dl>
              {group.shortcuts.map((shortcut) => (
                <div
                  key={shortcut.does}
                  className="flex min-h-9 items-center justify-between gap-4 border-b border-line-subtle py-1"
                >
                  <dt>{shortcut.does}</dt>
                  <dd className="flex flex-none items-center gap-1 text-sm text-muted">
                    {shortcut.keys.map((key, at) => (
                      <Fragment key={key}>
                        {at > 0 && <span>{shortcut.join ?? 'then'}</span>}
                        <Kbd>{key}</Kbd>
                      </Fragment>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
