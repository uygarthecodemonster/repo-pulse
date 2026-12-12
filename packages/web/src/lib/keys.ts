import { useEffect, useRef } from 'react';

/** True when the key was typed into a field, a menu or a dialog, where it is not a page shortcut. */
export function isTyping(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    return true;
  // An open menu or dialog has the keyboard to itself.
  return target.closest('[role="menu"], dialog') !== null;
}

/**
 * Calls the handler for every key pressed anywhere on the page, except text
 * typed into a field. A handler returns true when it used the key, and the
 * browser then does nothing more with it.
 */
export function useKeys(handler: (event: KeyboardEvent) => boolean, enabled = true): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      if (latest.current(event)) event.preventDefault();
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, [enabled]);
}

/** True for a plain key press, with no Ctrl, Alt or Cmd held. */
export function plain(event: KeyboardEvent): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey;
}

/** True on a Mac, where a shortcut is held with Cmd and not with Ctrl. */
export function onMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform);
}
