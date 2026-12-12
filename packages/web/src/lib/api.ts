import { API_BASE, type ApiError } from '@repo-pulse/shared';

/** A request to the local server that did not succeed. */
export class ApiFailure extends Error {
  constructor(
    /** The HTTP status, or 0 when the server could not be reached at all. */
    readonly status: number,
    readonly code: ApiError['error'] | 'unreachable',
  ) {
    super(code === 'unreachable' ? 'repo-pulse is not answering' : `The request failed: ${code}`);
    this.name = 'ApiFailure';
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>;

/** The address of an API route, with the parameters that have a value. */
export function apiUrl(route: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== null && value !== undefined && value !== '' && value !== false) {
      params.set(name, value === true ? '1' : String(value));
    }
  }
  const text = params.toString();
  return `${API_BASE}${route}${text === '' ? '' : `?${text}`}`;
}

async function send(url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiFailure(0, 'unreachable');
  }
  if (response.ok) return response;
  let code: ApiError['error'] = 'internal';
  try {
    code = ((await response.json()) as ApiError).error;
  } catch {
    // Not JSON: something other than repo-pulse answered.
  }
  throw new ApiFailure(response.status, code);
}

/** Reads from the local API. */
export async function getJson<T>(route: string, query?: Query): Promise<T> {
  return (await (await send(apiUrl(route, query))).json()) as T;
}

/** Changes something on this machine through the local API. Nothing it does reaches GitHub. */
export async function postJson(route: string, body: unknown): Promise<void> {
  await send(apiUrl(route), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
