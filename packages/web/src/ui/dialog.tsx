import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** What the dialog is, for a screen reader. */
  label: string;
  className?: string;
  children: ReactNode;
}

/**
 * A layer over the page. It is the browser's own dialog, which keeps the
 * keyboard inside it, closes on Escape and gives the focus back afterwards.
 * It opens and closes at once: it is opened from the keyboard.
 */
export function Dialog({ open, onClose, label, className, children }: DialogProps) {
  const element = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = element.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // A click on the dimmed page around the dialog closes it; the keyboard has Escape.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={element}
      aria-label={label}
      className={cn('dialog', className)}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === element.current) onClose();
      }}
    >
      {open && children}
    </dialog>
  );
}
