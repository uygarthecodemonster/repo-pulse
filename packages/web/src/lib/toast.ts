import { useSyncExternalStore } from 'react';

/** One line that confirms what just happened, with at most one way to undo it. */
export interface Toast {
  id: number;
  text: string;
  /** A command or a name, shown in the code face after the text. */
  code?: string;
  action?: { label: string; run: () => void };
}

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<() => void>();

function set(toast: Toast | null) {
  current = toast;
  for (const listener of listeners) listener();
}

/** Shows a toast in place of the one that is there. It leaves by itself. */
export function showToast(toast: Omit<Toast, 'id'>): void {
  clearTimeout(timer);
  set({ ...toast, id: nextId++ });
  // Something that can be undone stays long enough to be read and reached.
  timer = setTimeout(
    () => {
      set(null);
    },
    toast.action === undefined ? 2600 : 7000,
  );
}

export function dismissToast(): void {
  clearTimeout(timer);
  set(null);
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
