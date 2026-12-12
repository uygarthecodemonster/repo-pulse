import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listEvents } from './events.js';
import { fakeGitHub, type RestCall } from './github.test-support.js';
import { syncEvents } from './sync-events.js';

const noGraphql = () => {
  throw new Error('no GraphQL request is expected');
};
const push = (id: string) => ({
  id,
  type: 'PushEvent',
  actor: { login: 'rowan-vale' },
  created_at: '2026-03-09T09:30:00Z',
  payload: { ref: 'refs/heads/main' },
});

describe('syncEvents', () => {
  it('stores the new events of each repository, and skips what the feed does not show', async () => {
    const db = openDatabase(':memory:');
    const { github, restCalls } = fakeGitHub(noGraphql, (call) =>
      call.path.includes('/a/one/')
        ? Response.json([
            push('1'),
            { id: '2', type: 'WatchEvent', created_at: '2026-03-09T09:31:00Z' },
            null,
            { type: 'PushEvent' },
          ])
        : Response.json([]),
    );
    expect(await syncEvents(db, github, ['a/one', 'a/two'])).toEqual({
      checked: 2,
      added: 1,
      changed: ['a/one'],
    });
    expect(restCalls.map((call) => call.path)).toEqual([
      '/repos/a/one/events?per_page=50',
      '/repos/a/two/events?per_page=50',
    ]);
    expect(listEvents(db).map((event) => [event.id, event.repo, event.kind])).toEqual([
      ['1', 'a/one', 'push'],
    ]);
  });

  it('counts an event only the first time it is seen', async () => {
    const db = openDatabase(':memory:');
    await syncEvents(db, fakeGitHub(noGraphql, () => Response.json([push('1')])).github, ['a/one']);
    const again = fakeGitHub(noGraphql, () => Response.json([push('2'), push('1')]));
    expect(await syncEvents(db, again.github, ['a/one'])).toEqual({
      checked: 1,
      added: 1,
      changed: ['a/one'],
    });
  });

  it('sends the ETag from last time and does nothing on "not changed"', async () => {
    const db = openDatabase(':memory:');
    const answer = (call: RestCall) =>
      call.etag === 'W/"e1"'
        ? new Response(null, { status: 304 })
        : Response.json([push('1')], { headers: { etag: 'W/"e1"' } });
    await syncEvents(db, fakeGitHub(noGraphql, answer).github, ['a/one']);
    const second = fakeGitHub(noGraphql, answer);
    expect(await syncEvents(db, second.github, ['a/one'])).toEqual({
      checked: 1,
      added: 0,
      changed: [],
    });
    expect(second.restCalls[0]?.etag).toBe('W/"e1"');
  });

  it('skips a repository it cannot read, and an answer that is not a list', async () => {
    const db = openDatabase(':memory:');
    const { github } = fakeGitHub(noGraphql, (call) =>
      call.path.includes('/a/locked/')
        ? new Response(null, { status: 404 })
        : Response.json({ message: 'odd' }),
    );
    expect(await syncEvents(db, github, ['a/locked', 'a/odd'])).toEqual({
      checked: 2,
      added: 0,
      changed: [],
    });
  });
});
