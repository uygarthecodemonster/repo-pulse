import { API_BASE, type LiveEvent, type SyncStatus } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import type { Bus } from '../sync/bus.js';

/** What the live routes need from the sync. */
export interface LiveSource {
  bus: Bus<LiveEvent>;
  status: () => SyncStatus;
  /** Starts a sync of everything, without waiting for it. */
  syncNow: () => void;
  /** How often a comment is sent to keep an idle connection open. */
  heartbeatMs?: number;
}

/** One event in the format of a server-sent event stream. */
export function frame(event: LiveEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

/**
 * Adds the routes that keep an open page up to date:
 *
 * - `GET /events` is a stream of server-sent events. It starts with the
 *   current sync status, then passes on every live event. The events say
 *   which kinds of data changed, never the data itself: the page fetches
 *   what it shows, so the stream carries no repository names.
 * - `GET /status` is the same status for a client that does not stream.
 * - `POST /sync` is the "sync now" button.
 */
export function addLiveRoutes(app: Hono, live: LiveSource): void {
  app.get(`${API_BASE}/status`, (c) => c.json<SyncStatus>(live.status()));

  app.post(`${API_BASE}/sync`, (c) => {
    live.syncNow();
    return c.json({ accepted: true }, 202);
  });

  app.get(`${API_BASE}/events`, (c) => {
    const encoder = new TextEncoder();
    let stop = (): void => undefined;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const write = (text: string) => {
          try {
            controller.enqueue(encoder.encode(text));
          } catch {
            // The page went away between two events.
            stop();
          }
        };
        // If the connection drops, the browser tries again after three seconds.
        write('retry: 3000\n\n');
        write(frame({ type: 'status', status: live.status() }));

        const unsubscribe = live.bus.subscribe((event) => {
          write(frame(event));
        });
        const heartbeat = setInterval(() => {
          write(': keep-alive\n\n');
        }, live.heartbeatMs ?? 25_000);
        heartbeat.unref();

        stop = () => {
          unsubscribe();
          clearInterval(heartbeat);
        };
        c.req.raw.signal.addEventListener('abort', () => {
          stop();
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        });
      },
      cancel() {
        stop();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        // Tells a proxy in between, if there ever is one, not to hold events back.
        'X-Accel-Buffering': 'no',
      },
    });
  });
}
