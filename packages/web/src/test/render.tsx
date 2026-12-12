import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import { createQueryClient } from '../lib/queries';
import { TooltipProvider } from '../ui/tooltip';

// Each test starts from an empty page.
afterEach(cleanup);

// The test browser has no dialogs of its own: opening one marks it open and,
// as a browser does, puts the keyboard on the first thing in it that takes it.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
    this.querySelector<HTMLElement>('input, button, a[href], [tabindex]')?.focus();
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}

/**
 * A server that answers from a table of routes, and remembers what it was
 * asked. An answer is the body, a function of the address and what was
 * sent that gives it, or null for an answer without one.
 */
export function fakeServer(routes: Record<string, unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const sent = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ url, body: sent });
      const route = url.split('?')[0] ?? '';
      if (!(url in routes) && !(route in routes)) {
        return Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }));
      }
      const answer = url in routes ? routes[url] : routes[route];
      const body: unknown =
        typeof answer === 'function'
          ? (answer as (url: string, sent: unknown) => unknown)(url, sent)
          : answer;
      return Promise.resolve(
        body === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(body)),
      );
    }),
  );
  return calls;
}

export interface PageOptions {
  /** The address the page is at. */
  at?: string;
  client?: QueryClient;
}

/** Renders a view as it is on the page: with a router, the data client and tooltips around it. */
export function renderPage(
  view: ReactElement,
  { at = '/', client = createQueryClient() }: PageOptions = {},
) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[at]}>{view}</MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  };
}

export { render };
export { screen, within, waitFor, fireEvent, act } from '@testing-library/react';
