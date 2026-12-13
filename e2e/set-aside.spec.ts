import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { open } from './support.js';

interface Need {
  kind: string;
  repo: string;
  title: string;
}

/** What a project set aside still shows, as the server has it. */
const KEPT = ['secret', 'agent-waiting', 'mission-waiting', 'mission-capped'];

/** A project of the demo with something that needs the user and that a break hides, never the one it set aside. */
async function someProject(request: APIRequestContext) {
  const { needs, aside } = (await (await request.get('/api/v1/needs')).json()) as {
    needs: Need[];
    aside: { repo: string }[];
  };
  const held = new Set(aside.map((entry) => entry.repo));
  const need = needs.find((entry) => !KEPT.includes(entry.kind) && !held.has(entry.repo));
  if (need === undefined) throw new Error('the demo has nothing a break would hide');
  const hidden = needs.filter((entry) => entry.repo === need.repo && !KEPT.includes(entry.kind));
  return { need, hidden, name: need.repo.split('/').pop() ?? need.repo };
}

let setAside: string | null = null;

// The demo is shared by every test: whatever this one sets aside, it takes up again.
test.afterEach(async ({ request }) => {
  if (setAside !== null)
    await request.post('/api/v1/projects/resume', { data: { repo: setAside } });
  setAside = null;
});

test('a project is set aside from one of its needs, and taken up again', async ({
  page,
  request,
}) => {
  const { need, hidden, name } = await someProject(request);
  await open(page, '/');
  const lane = page.getByRole('region', { name: 'Need you' });
  await expect(lane.getByText(need.title, { exact: true })).toBeVisible();

  await lane.getByRole('button', { name: `More for ${need.title}` }).click();
  await page.getByRole('menuitem', { name: 'Set aside this project…' }).click();
  const dialog = page.getByRole('dialog', { name: `Set aside ${name}` });
  await expect(dialog).toBeVisible();
  // The keyboard starts in the first field.
  await expect(dialog.getByLabel('Why')).toBeFocused();
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .disableRules(['region'])
    .analyze();
  expect(axe.violations.map((violation) => violation.id)).toEqual([]);

  await page.keyboard.type('Waiting for the API freeze');
  await dialog.getByRole('checkbox', { name: 'End early when I work on it again' }).uncheck();
  setAside = need.repo;
  await dialog.getByRole('button', { name: 'Set aside' }).click();
  await expect(dialog).toBeHidden();

  for (const entry of hidden)
    await expect(lane.getByText(entry.title, { exact: true })).toHaveCount(0);
  // The tile's words are in a box of their own after its name, so a browser may put a space before the comma.
  await expect(
    page
      .getByRole('list', { name: 'Repositories, most urgent first' })
      .getByRole('button', { name: new RegExp(`^${name} ?, set aside until \\d+ \\w+$`) }),
  ).toBeVisible();

  // The demo has one project set aside of its own, for the same reason.
  await lane.getByRole('button', { name: '2 projects are set aside' }).click();
  await expect(lane.getByText('Waiting for the API freeze')).toHaveCount(2);
  await lane.getByRole('button', { name: `Resume project ${name}` }).click();
  await expect(lane.getByText(need.title, { exact: true })).toBeVisible();
  await expect(lane.getByRole('button', { name: `Resume project ${name}` })).toHaveCount(0);
  await expect(lane.getByRole('button', { name: '1 project is set aside' })).toBeVisible();
  setAside = null;
});

test("the keyboard goes back to the need's menu button, or to the lane when the need left", async ({
  page,
  request,
}) => {
  const { need, name } = await someProject(request);
  await open(page, '/');
  const lane = page.getByRole('region', { name: 'Need you' });
  const more = lane.getByRole('button', { name: `More for ${need.title}` });
  const dialog = page.getByRole('dialog', { name: `Set aside ${name}` });
  /** Opens the dialog from the need's menu, by the keyboard alone. */
  const ask = async () => {
    await more.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('End');
    await expect(page.getByRole('menuitem', { name: 'Set aside this project…' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog.getByLabel('Why')).toBeFocused();
  };

  // The menu item that opened it has gone: the keyboard is back on the menu's button.
  await ask();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(more).toBeFocused();

  // Set aside, the need leaves the list, and the keyboard lands on the lane.
  await ask();
  await page.keyboard.type('Waiting for the API freeze');
  setAside = need.repo;
  await dialog.getByRole('button', { name: 'Set aside' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(more).toHaveCount(0);
  await expect(page.locator('#lane-needs')).toBeFocused();
});

test('on a repository page the keyboard goes back to the button that set it aside', async ({
  page,
  request,
}) => {
  const { need, name } = await someProject(request);
  await open(page, `/repos/${need.repo}`);
  const button = page.getByRole('button', { name: 'Set aside…' });
  const dialog = page.getByRole('dialog', { name: `Set aside ${name}` });

  await button.focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Why')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Why')).toBeFocused();
  await page.keyboard.type('Waiting for the API freeze');
  setAside = need.repo;
  await dialog.getByRole('button', { name: 'Set aside' }).click();
  await expect(dialog).toBeHidden();
  // The same button now takes the project up again.
  await expect(page.getByRole('button', { name: 'Resume project' })).toBeFocused();
});

test('the server refuses a break for a project it does not know, out of range or with no reason', async ({
  request,
}) => {
  const { need } = await someProject(request);
  const ask = (data: object) => request.post('/api/v1/projects/set-aside', { data });
  // Ten days ahead is within the range on any machine's calendar.
  const until = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const good = { repo: need.repo, reason: 'Later', until, endsOnActivity: true };
  expect((await ask({ ...good, repo: 'rowan-vale/no-such-project' })).status()).toBe(404);
  expect((await ask({ ...good, until: '2000-01-01' })).status()).toBe(400);
  expect((await ask({ ...good, until: '2099-01-01' })).status()).toBe(400);
  expect((await ask({ ...good, reason: ' ' })).status()).toBe(400);
  expect(
    (await request.post('/api/v1/projects/resume', { data: { repo: need.repo } })).status(),
  ).toBe(404);
});
