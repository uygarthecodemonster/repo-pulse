import { Menu as MenuIcon, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { cn } from '../lib/cn';
import { useAppBadge } from '../lib/badge';
import { useNeedNotifications } from '../lib/notify';
import {
  setCalm,
  setTheme,
  THEME_CHOICES,
  useCalm,
  useTheme,
  type ThemeChoice,
} from '../lib/theme';
import { IconButton } from '../ui/button';
import { Menu, MenuChoice, MenuLabel, MenuSeparator } from '../ui/menu';
import { Footer } from './footer';
import { FreshnessMark } from './freshness';
import { Palette } from './palette';
import { ShortcutList, useShellKeys, type KeyedView } from './shortcuts';
import { SetAsideDialog } from './set-aside-dialog';
import { Toaster } from './toaster';

export type View = KeyedView;

const THEME: Record<ThemeChoice, { label: string; icon: LucideIcon }> = {
  system: { label: 'Same as the system', icon: Monitor },
  light: { label: 'Light', icon: Sun },
  dark: { label: 'Dark', icon: Moon },
};

function ThemeMenu() {
  const theme = useTheme();
  const calm = useCalm();
  return (
    <Menu trigger={<IconButton icon={THEME[theme].icon} label="Theme and motion" />}>
      <MenuLabel>Theme</MenuLabel>
      {THEME_CHOICES.map((choice) => (
        <MenuChoice
          key={choice}
          icon={THEME[choice].icon}
          chosen={theme === choice}
          onSelect={() => {
            setTheme(choice);
          }}
        >
          {THEME[choice].label}
        </MenuChoice>
      ))}
      <MenuSeparator />
      <MenuChoice
        chosen={calm}
        onSelect={() => {
          setCalm(!calm);
        }}
      >
        Stop all motion
      </MenuChoice>
    </Menu>
  );
}

/** At phone width the views are in a menu. */
function ViewMenu({ views }: { views: readonly View[] }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <Menu
      align="start"
      trigger={<IconButton icon={MenuIcon} label="Views" className="sm:hidden" />}
    >
      {views.map((view) => (
        <MenuChoice
          key={view.to}
          chosen={view.to === '/' ? pathname === '/' : pathname.startsWith(view.to)}
          onSelect={() => void navigate(view.to)}
        >
          {view.label}
        </MenuChoice>
      ))}
    </Menu>
  );
}

export interface ShellProps {
  views: readonly View[];
  /** What else sits between the views and the freshness mark, beside the palette's button. */
  tools?: ReactNode;
}

/** What is around every view: the views to go to, how fresh the data is, and the theme. */
export function Shell({ views, tools }: ShellProps) {
  const [help, setHelp] = useState(false);
  const showHelp = () => {
    setHelp(true);
  };
  useShellKeys(views, showHelp);
  useNeedNotifications();
  useAppBadge();
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-popover"
      >
        Skip to content
      </a>
      <header className="flex h-14 items-center gap-6 border-b border-line-subtle px-6 max-sm:gap-2 max-sm:px-3">
        <ViewMenu views={views} />
        <Link
          to="/"
          className="flex flex-none items-center gap-2 text-md font-semibold tracking-[-0.01em]"
        >
          {/* The mark: the ring of work in flight, standing still. */}
          <span aria-hidden className="grid size-[18px] place-items-center rounded-md bg-fg">
            <span className="size-2 rounded-full bg-bg" />
          </span>
          repo-pulse
        </Link>
        <nav aria-label="Views" className="flex gap-1 max-sm:hidden">
          {views.map((view) => (
            <NavLink
              key={view.to}
              to={view.to}
              end={view.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex h-8 items-center rounded-md px-3 transition-colors duration-100',
                  isActive
                    ? 'bg-selected font-medium text-fg'
                    : 'text-muted hover:bg-hover hover:text-fg',
                )
              }
            >
              {view.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-4 max-sm:gap-1">
          <Palette views={views} onHelp={showHelp} />
          {tools}
          <FreshnessMark />
          <ThemeMenu />
        </div>
      </header>
      {/* At least a screen tall, header aside, so the footer starts below the fold and a view that
          grows as its data arrives does not push it off the screen. */}
      <main
        id="main"
        className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-[1440px] px-6 pt-4 pb-6 max-sm:px-4"
      >
        <Outlet />
      </main>
      <Footer onHelp={showHelp} />
      <ShortcutList
        views={views}
        open={help}
        onClose={() => {
          setHelp(false);
        }}
      />
      <SetAsideDialog />
      <Toaster />
    </>
  );
}

/** Shown for an address that is not a view. */
export function NotFound() {
  return (
    <div className="grid justify-items-start gap-2 py-12">
      <h1 className="text-lg font-semibold">There is no view at this address</h1>
      <p className="text-muted">It may be from an older version of repo-pulse.</p>
      <Link to="/" className="font-medium text-accent underline underline-offset-2">
        Go to the overview
      </Link>
    </div>
  );
}
