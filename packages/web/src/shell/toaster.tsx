import { X } from 'lucide-react';
import { dismissToast, useToast } from '../lib/toast';
import { Button, IconButton } from '../ui/button';

/** Where a toast is shown: one line at the bottom of the page, read out politely. */
export function Toaster() {
  const toast = useToast();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {toast !== null && (
        <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-lg bg-fg py-1 pr-1 pl-3 text-bg shadow-popover">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="flex-none font-medium">{toast.text}</span>
            {toast.code !== undefined && (
              <span className="mono truncate opacity-85">{toast.code}</span>
            )}
          </span>
          {toast.action !== undefined && (
            <Button
              className="border-bg/40 bg-transparent text-bg hover:border-bg hover:bg-transparent"
              onClick={() => {
                toast.action?.run();
                dismissToast();
              }}
            >
              {toast.action.label}
            </Button>
          )}
          <IconButton
            icon={X}
            label="Close"
            className="text-bg/80 hover:bg-bg/15 hover:text-bg"
            onClick={dismissToast}
          />
        </div>
      )}
    </div>
  );
}
