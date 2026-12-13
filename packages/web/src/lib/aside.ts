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

let asked: AsideProject | null = null;
const listeners = new Set<() => void>();

function set(project: AsideProject | null) {
  asked = project;
  for (const listener of listeners) listener();
}

/** Opens the dialog that sets a project aside. */
export function askSetAside(project: AsideProject): void {
  set(project);
}

/** Closes it, whether it was answered or not. */
export function closeSetAside(): void {
  set(null);
}

/** The project the dialog is open for, or null while it is closed. */
export function useAskedAside(): AsideProject | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => asked,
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
