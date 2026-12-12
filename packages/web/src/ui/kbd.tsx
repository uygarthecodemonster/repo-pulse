import type { ReactNode } from 'react';

/** A key on the keyboard. Shown only where the key works. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="mono inline-flex h-5 min-w-5 items-center justify-center rounded-sm border border-line bg-surface px-1 text-xs leading-none text-muted">
      {children}
    </kbd>
  );
}
