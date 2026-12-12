import type { Action } from '@repo-pulse/shared';
import { showToast } from './toast';

/** Puts text on the clipboard and says so. Returns false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    showToast({ text: 'Copied', code: text });
    return true;
  } catch {
    showToast({ text: 'Could not copy. Select it here:', code: text });
    return false;
  }
}

/**
 * Carries out an item's action. repo-pulse never writes to GitHub, so an
 * action is one of three things: a page opened in a new tab, a command put
 * on the clipboard, or a folder opened in the editor.
 */
export function runAction(action: Action): void {
  if (action.method === 'copy') void copyText(action.target);
  else if (action.method === 'link') window.open(action.target, '_blank', 'noopener,noreferrer');
  // An editor link starts another program and leaves the page where it is.
  else window.location.assign(action.target);
}
