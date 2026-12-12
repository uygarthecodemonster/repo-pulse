import type { LiveEvent } from '@repo-pulse/shared';
import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { apiUrl } from './api';
import { DATA, STATUS } from './queries';

/** Whether the page hears from the local server: not yet, yes, or no longer. */
export type Link = 'connecting' | 'open' | 'lost';

let link: Link = 'connecting';
const listeners = new Set<() => void>();

function setLink(next: Link) {
  if (next === link) return;
  link = next;
  for (const listener of listeners) listener();
}

export function useLink(): Link {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => link,
  );
}

/** How long to wait before asking again, when the server refused the stream outright. */
const RECONNECT_MS = 5000;

/**
 * Keeps the page up to date. The server's event stream says which kinds of
 * data changed, never the data itself; the page then reads again what it
 * shows. Returns a function that stops listening.
 */
export function connectLive(
  client: QueryClient,
  open: () => EventSource = () => new EventSource(apiUrl('/events')),
): () => void {
  let events: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const connect = () => {
    events = open();
    events.addEventListener('open', () => {
      // Something may have changed while the page was not listening.
      if (link === 'lost') void client.invalidateQueries({ queryKey: DATA });
      setLink('open');
    });
    events.addEventListener('status', (message) => {
      const event = JSON.parse((message as MessageEvent<string>).data) as LiveEvent;
      if (event.type === 'status') client.setQueryData(STATUS, event.status);
    });
    events.addEventListener('changed', () => {
      void client.invalidateQueries({ queryKey: DATA });
    });
    events.addEventListener('error', () => {
      setLink('lost');
      // The browser tries again by itself, unless the server answered with a refusal.
      if (events.readyState === EventSource.CLOSED && !stopped) {
        timer = setTimeout(connect, RECONNECT_MS);
      }
    });
  };
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    events.close();
    setLink('connecting');
  };
}
