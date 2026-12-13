import { useSyncExternalStore } from 'react';

/*
 * Which project the user is about to set aside. Any need's menu and a
 * repository's page can ask; one dialog, kept beside the toasts, answers.
 */

/** A project, as the dialog names it. */
export interface AsideProject {
  repo: string;
  name: string;
}

/**
 * Where the keyboard goes once the dialog has closed. The browser gives
 * the focus back to what had it when the dialog opened, but a menu item
 * that opens it leaves the page as it does, and a need set aside leaves
 * with its project, or moves when a break keeps it: what asked knows
 * where to look.
 */
export type FocusBack = () => HTMLElement | null;

interface Asked {
  project: AsideProject;
  back: FocusBack | undefined;
}

let asked: Asked | null = null;
/** Where the keyboard goes for the dialog that is closing, until it is given back. */
let closing: FocusBack | null = null;
const listeners = new Set<() => void>();

function set(next: Asked | null) {
  asked = next;
  for (const listener of listeners) listener();
}

/** Opens the dialog that sets a project aside; `back` says where the keyboard goes after. */
export function askSetAside(project: AsideProject, back?: FocusBack): void {
  closing = null;
  set({ project, back });
}

/** Closes it, whether it was answered or not. Closing it again changes nothing. */
export function closeSetAside(): void {
  if (asked === null) return;
  closing = asked.back ?? null;
  set(null);
}

/**
 * Puts the keyboard where what asked wants it, once the dialog has closed
 * and the browser has given the focus back. It looks a timer later: a
 * project set aside leaves the cached lists at once, but the page follows
 * on a timer the cache set before the dialog closed, and timers keep
 * their order.
 */
export function giveFocusBack(): void {
  const back = closing;
  closing = null;
  if (back === null) return;
  setTimeout(() => {
    const target = back();
    if (target?.isConnected === true) target.focus();
  }, 0);
}

/** The project the dialog is open for, or null while it is closed. */
export function useAskedAside(): AsideProject | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => asked?.project ?? null,
  );
}

const DAY_WORDS = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/**
 * A day on the user's calendar in short, such as "12 Jan". The day is
 * already the user's, so it is read and said in UTC, where no clock moves it.
 */
export function dayWords(day: string): string {
  return DAY_WORDS.format(new Date(`${day}T00:00:00Z`));
}

/** What a project set aside says of itself: "Set aside until 12 Jan". */
export function asideWords(until: string): string {
  return `Set aside until ${dayWords(until)}`;
}

/** A day on the user's calendar as `YYYY-MM-DD`, `days` after the one of `now`. */
export function dayAfter(now: Date, days: number): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${String(day.getFullYear())}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}
