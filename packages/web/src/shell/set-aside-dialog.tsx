import { ASIDE_REASON_MAX } from '@repo-pulse/shared';
import { useId, useState } from 'react';
import {
  closeSetAside,
  dayAfter,
  giveFocusBack,
  useAskedAside,
  type AsideProject,
} from '../lib/aside';
import { useAsideActions } from '../lib/queries';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';

/** How far ahead the break ends unless the user says otherwise. */
const DEFAULT_DAYS = 14;
/** The latest day it can end: a year ahead. The server takes a day more, for a page behind its zone. */
const MOST_DAYS = 365;

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 text-fg focus-visible:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** What the user is asked: why, until when, and whether coming back to it ends the break. */
function SetAsideForm({ project }: { project: AsideProject }) {
  const { setAside } = useAsideActions();
  const [today] = useState(() => new Date());
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState(() => dayAfter(today, DEFAULT_DAYS));
  const [endsOnActivity, setEndsOnActivity] = useState(true);
  const id = useId();
  const first = dayAfter(today, 1);
  const last = dayAfter(today, MOST_DAYS);
  const ready = reason.trim() !== '' && until >= first && until <= last;

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        closeSetAside();
        void setAside(project, { reason: reason.trim(), until, endsOnActivity });
      }}
    >
      <header className="flex h-12 flex-none items-center border-b border-line-subtle px-4">
        <h2 className="truncate text-md font-semibold">Set aside {project.name}</h2>
      </header>
      <div className="grid gap-4 overflow-y-auto p-4">
        <p className="text-sm text-muted">
          What it needs leaves the page until the break ends. A secret, an agent or a team that
          waits for you still shows.
        </p>
        <div className="grid gap-1">
          <label htmlFor={`${id}-reason`} className="text-sm font-medium">
            Why
          </label>
          <textarea
            id={`${id}-reason`}
            required
            rows={3}
            maxLength={ASIDE_REASON_MAX}
            value={reason}
            aria-describedby={`${id}-count`}
            className={`${FIELD} resize-none py-1.5`}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
          <p id={`${id}-count`} className="text-xs text-muted">
            {reason.length} of {ASIDE_REASON_MAX} characters
          </p>
        </div>
        <div className="grid justify-items-start gap-1">
          <label htmlFor={`${id}-until`} className="text-sm font-medium">
            Until
          </label>
          <input
            id={`${id}-until`}
            type="date"
            required
            min={first}
            max={last}
            value={until}
            className={`${FIELD} h-8 w-auto`}
            onChange={(event) => {
              setUntil(event.target.value);
            }}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={endsOnActivity}
            className="size-4 accent-fg"
            onChange={(event) => {
              setEndsOnActivity(event.target.checked);
            }}
          />
          End early when I work on it again
        </label>
      </div>
      <footer className="flex flex-none justify-end gap-2 border-t border-line-subtle px-4 py-3">
        <Button className="h-8" onClick={closeSetAside}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!ready}>
          Set aside
        </Button>
      </footer>
    </form>
  );
}

/**
 * The one dialog that sets a project aside, for whichever need's menu or
 * repository page asked. It is the browser's own dialog: the keyboard
 * stays in it and Escape closes it. Then the focus goes where what asked
 * says, as the menu item that opened it is gone by then.
 */
export function SetAsideDialog() {
  const project = useAskedAside();
  return (
    <Dialog
      open={project !== null}
      onClose={closeSetAside}
      afterClose={giveFocusBack}
      label={project === null ? 'Set aside' : `Set aside ${project.name}`}
    >
      {project !== null && <SetAsideForm key={project.repo} project={project} />}
    </Dialog>
  );
}
