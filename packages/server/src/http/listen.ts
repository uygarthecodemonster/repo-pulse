import type { AddressInfo } from 'node:net';
import { serve, type ServerType } from '@hono/node-server';
import type { Hono } from 'hono';
import { LOOPBACK } from '../security/local-only.js';

export interface RunningServer {
  /** The port in use. It differs from the one asked for only when that was 0. */
  port: number;
  /** The address to open in a browser. */
  url: string;
  close: () => Promise<void>;
}

/**
 * Starts listening on the loopback address, and on no other. The application
 * is built once the port is known, because its checks need the real port.
 * Pass port 0 to let the system choose a free one, as the tests do.
 */
export function listen(port: number, createApp: (port: number) => Hono): Promise<RunningServer> {
  return new Promise((resolve, reject) => {
    let app: Hono | undefined;
    const server: ServerType = serve(
      {
        fetch: (request) => app?.fetch(request) ?? new Response(null, { status: 503 }),
        port,
        hostname: LOOPBACK,
      },
      (info: AddressInfo) => {
        app = createApp(info.port);
        resolve({
          port: info.port,
          url: `http://${LOOPBACK}:${info.port}`,
          close: () => close(server),
        });
      },
    );
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'EADDRINUSE'
          ? new Error(`Port ${port} is already in use. repo-pulse may already be running.`, {
              cause: error,
            })
          : error,
      );
    });
  });
}

function close(server: ServerType): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
