import { useSyncExternalStore } from 'react';

/** The theme the user picked, or `system` to follow the machine. */
export type ThemeChoice = 'system' | 'light' | 'dark';
export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

const THEME_KEY = 'repo-pulse.theme';
const CALM_KEY = 'repo-pulse.calm';
const listeners = new Set<() => void>();

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage can be turned off; the choice then lasts for this visit only.
    return null;
  }
}

function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // See above.
  }
}

export function themeChoice(): ThemeChoice {
  const value = document.documentElement.dataset['theme'];
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Picks a theme. `system` removes the choice, and the page follows the machine again. */
export function setTheme(choice: ThemeChoice): void {
  if (choice === 'system') delete document.documentElement.dataset['theme'];
  else document.documentElement.dataset['theme'] = choice;
  store(THEME_KEY, choice === 'system' ? null : choice);
  for (const listener of listeners) listener();
}

export function isCalm(): boolean {
  return document.documentElement.dataset['calm'] === 'true';
}

/** The calm switch: stops everything that moves, whatever the system's own setting says. */
export function setCalm(calm: boolean): void {
  if (calm) document.documentElement.dataset['calm'] = 'true';
  else delete document.documentElement.dataset['calm'];
  store(CALM_KEY, calm ? 'true' : null);
  for (const listener of listeners) listener();
}

/** Applies what was chosen on an earlier visit. Called once, before the page is drawn. */
export function restoreChoices(): void {
  const theme = stored(THEME_KEY);
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset['theme'] = theme;
  if (stored(CALM_KEY) === 'true') document.documentElement.dataset['calm'] = 'true';
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(subscribe, themeChoice);
}

export function useCalm(): boolean {
  return useSyncExternalStore(subscribe, isCalm);
}
