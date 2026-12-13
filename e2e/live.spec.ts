import { expect, test, type Page } from '@playwright/test';
import { open } from './support.js';

/** The number in front of "Need you": how many things are shown as needing the user. */
const needCount = async (page: Page) => {
  const lane = page.getByRole('region', { name: 'Need you' });
  await expect(lane).toBeVisible();
  return Number(await lane.locator('span, div').filter({ hasText: /^\d+$/ }).first().innerText());
};

test.describe('live updates', () => {
  test('what changes in one window shows in another, without a reload', async ({
    page,
    context,
  }) => {
    await open(page, '/');
    const other = await context.newPage();
    await open(other, '/');
    const before = await needCount(other);
    expect(before).toBeGreaterThan(2);

    // The other window is told about nothing: it only listens to the server.
    let reloads = 0;
    other.on('framenavigated', () => reloads++);

    // In the first window, the last thing on the list is put away.
    const lane = page.getByRole('region', { name: 'Need you' });
    await lane
      .getByRole('button', { name: /^More for / })
      .last()
      .click();
    await page.getByRole('menuitem', { name: 'Dismiss until it changes' }).click();
    await expect.poll(() => needCount(page)).toBe(before - 1);

    // The second window follows by itself.
    await expect.poll(() => needCount(other)).toBe(before - 1);
    expect(reloads).toBe(0);

    // And back again: brought back in the second window, it returns in the first.
    await other.getByRole('button', { name: /snoozed or dismissed$/ }).click();
    await other.getByRole('button', { name: 'Bring back' }).first().click();
    await expect.poll(() => needCount(page)).toBe(before);
    await other.close();
  });

  test('an agent that starts to wait shows up the moment its hook says so', async ({
    page,
    request,
  }) => {
    await open(page, '/agents');
    const waiting = page
      .getByRole('region', { name: 'Waiting for you' })
      .getByRole('heading', { level: 3 });
    const before = await waiting.count();
    const working = page.getByRole('region', { name: 'Working' }).getByRole('listitem');
    await expect(working).toHaveCount(1);

    // What Claude Code's hook posts when a session stops to ask: its id and its folder, nothing more.
    const agents = (await (await request.get('/api/v1/agents')).json()) as {
      sessions: { id: string; state: string; folder: string }[];
    };
    const session = agents.sessions.find((entry) => entry.state === 'working');
    if (session === undefined) throw new Error('the demo has no agent at work');
    const say = (event: string) =>
      request.post('/api/v1/agent-events', {
        data: { event, session: session.id, cwd: session.folder },
      });
    expect((await say('waiting')).status()).toBe(204);

    // The page was not touched: it heard it from the server.
    await expect(waiting).toHaveCount(before + 1);
    await expect(working).toHaveCount(0);

    // The agent is answered and works on.
    expect((await say('active')).status()).toBe(204);
    await expect(waiting).toHaveCount(before);
    await expect(working).toHaveCount(1);
  });

  test('says how fresh the data is, and syncs on request', async ({ page }) => {
    await open(page, '/');
    await expect(page.getByText(/^Synced /).first()).toBeVisible();
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText(/^Synced (just now|now|\d+s ago)/).first()).toBeVisible();
  });
});
