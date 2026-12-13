import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { open, settled, VIEWS, violations } from './support.js';

/*
 * Conductor in the demo: every item that comes from it leads to Conductor's
 * own page for it, here the demo's stand-in, which shows what it was asked
 * for. The names and ids are the demo's invented ones (conductor/fixture.ts).
 */

/** The stand-in's origin, as the demo's server reads it. */
async function standIn(request: APIRequestContext): Promise<string> {
  const { status } = (await (await request.get('/api/v1/conductor')).json()) as {
    status: { state: string; url: string | null; tokenFrom: string };
  };
  expect(status).toMatchObject({ state: 'connected', tokenFrom: 'demo' });
  expect(status.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  return status.url ?? '';
}

/** Follows a link that opens in a tab of its own, and gives that tab once it is at the address the link named. */
async function follow(link: Locator): Promise<Page> {
  const href = await link.getAttribute('href');
  const [tab] = await Promise.all([link.page().context().waitForEvent('page'), link.click()]);
  await tab.waitForLoadState();
  if (href !== null) expect(tab.url()).toBe(href);
  return tab;
}

/** Checks that a tab shows the stand-in's page of this kind, with these details, and closes it. */
async function checkStandInPage(tab: Page, kind: string, details: [string, string][]) {
  await expect(tab).toHaveTitle('Stand-in for Conductor');
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText(kind);
  await expect(tab.locator('dt')).toHaveText(details.map(([name]) => name));
  await expect(tab.locator('dd')).toHaveText(details.map(([, value]) => value));
  await tab.close();
}

/** What a Send a team link asks Conductor for, read from its address. */
function askedFor(href: string | null, origin: string) {
  // Every value is percent-encoded, a space as %20: a + would reach a Conductor that decodes each value as a +.
  expect(href).not.toContain('+');
  const url = new URL(href ?? '');
  expect(url.origin).toBe(origin);
  expect(url.pathname).toBe('/missions/new');
  expect([...url.searchParams.keys()]).toEqual(['repo', 'task', 'source', 'ref']);
  expect(url.searchParams.get('source')).toBe('repo-pulse');
  expect(url.searchParams.get('ref')).toMatch(/^n[0-9a-f]{15}$/);
  const value = (name: string) => url.searchParams.get(name) ?? '';
  return {
    repo: value('repo'),
    task: value('task'),
    ref: value('ref'),
    details: (['repo', 'task', 'source', 'ref'] as const).map((name): [string, string] => [
      name,
      value(name),
    ]),
  };
}

/** The need a Send a team link's ref names, as repo-pulse resolves it. Conductor trusts the link only if its repo is the need's. */
async function needOfRef(
  request: APIRequestContext,
  ref: string,
): Promise<{ id: string; repo: string }> {
  const response = await request.get(`/api/v1/needs/${ref}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as { id: string; repo: string };
}

/** What Conductor waits for, each under Need you with the link to Conductor's page for it. */
const NEEDS = [
  {
    id: 'mission-waiting:m-4c1e',
    action: 'Answer in Conductor',
    path: '/attention/qu-042',
    page: 'Waiting for you',
    details: [['Item', 'qu-042']],
  },
  {
    id: 'mission-failed:m-2f19',
    action: 'Open result',
    path: '/missions/m-2f19/result',
    page: 'Result',
    details: [['Mission', 'm-2f19']],
  },
  {
    id: 'mission-stalled:m-61b7',
    action: 'Open mission',
    path: '/missions/m-61b7',
    page: 'Mission',
    details: [['Mission', 'm-61b7']],
  },
  {
    id: 'mission-review:m-6a90',
    action: 'Review result',
    path: '/missions/m-6a90/result',
    page: 'Result',
    details: [['Mission', 'm-6a90']],
  },
  {
    id: 'mission-capped:m-7e02',
    action: 'Open mission',
    path: '/missions/m-7e02',
    page: 'Mission',
    details: [['Mission', 'm-7e02']],
  },
] satisfies {
  id: string;
  action: string;
  path: string;
  page: string;
  details: [string, string][];
}[];

test.describe('Conductor in the demo', () => {
  test('each thing Conductor waits for opens its page in Conductor', async ({ page, request }) => {
    const origin = await standIn(request);
    await open(page, '/');
    const lane = page.getByRole('region', { name: 'Need you' });
    for (const need of NEEDS) {
      const link = lane
        .locator(`[data-need="${need.id}"]`)
        .getByRole('link', { name: need.action, exact: true });
      await expect(link, need.id).toHaveAttribute('href', `${origin}${need.path}`);
      await checkStandInPage(await follow(link), need.page, need.details);
    }
  });

  test('a running mission in Moving opens in Conductor, and its team on the agents page', async ({
    page,
    request,
  }) => {
    const origin = await standIn(request);
    await open(page, '/');
    const moving = page.getByRole('region', { name: 'Moving' });
    const mission = moving.getByRole('link', { name: 'Search index', exact: true });
    await expect(mission).toHaveAttribute('href', `${origin}/missions/m-5d20`);
    await checkStandInPage(await follow(mission), 'Mission', [['Mission', 'm-5d20']]);

    // The team is inside repo-pulse: the link opens the agents page at it.
    await moving.getByRole('link', { name: 'Show team of Search index' }).click();
    await expect(page).toHaveURL(/\/agents#mission-m-5d20$/);
    await settled(page);
    const team = page.getByRole('article', { name: 'Search index' });
    await expect(team).toHaveAttribute('id', 'mission-m-5d20');
    await expect(team).toBeInViewport();
  });

  // A phone, two lanes at 768, the narrowest three lanes at 1100, the README's
  // window at 1280, and two wider desktops.
  for (const width of [390, 768, 1100, 1280, 1440, 1920]) {
    test(`a running mission's name and words in Moving are read in full, ${String(width)} wide`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, '/');
      const title = { name: 'Search index', exact: true } as const;
      const row = page
        .getByRole('region', { name: 'Moving' })
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', title) });
      const name = row.getByRole('link', title);
      await expect(name).toBeVisible();
      // Its line says how far along it is in words, so no bar takes room from its name.
      const words = row.getByText('3 of 5 agents done', { exact: false });
      await expect(words).toBeVisible();
      await expect(row.getByRole('img', { name: /percent done/ })).toHaveCount(0);
      // Its team is a link at every width: it ends the words' line, or goes under it.
      const team = row.getByRole('link', { name: 'Show team of Search index' });
      await expect(team).toBeVisible();
      /** How much of a line is cut off: the name's line cuts what does not fit, so it must hold all of it. */
      const cut = (element: HTMLElement | SVGElement) => {
        const line = element.closest('p');
        return line === null ? null : line.scrollWidth - line.clientWidth;
      };
      expect(await name.evaluate(cut)).toBe(0);
      // The words' line wraps instead: none of it may be cut off, across or down, and it ends
      // in no ellipsis and is clamped to no number of lines.
      expect(await words.evaluate(cut)).toBe(0);
      expect(
        await words.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            down: element.scrollHeight - element.clientHeight,
            ellipsis: style.textOverflow,
            clamp: style.webkitLineClamp,
          };
        }),
      ).toEqual({ down: 0, ellipsis: 'clip', clamp: 'none' });
      // The words lie inside their row, and "Show team" lies over none of them.
      const [rowBox, wordsBox, teamBox] = await Promise.all([
        row.boundingBox(),
        words.boundingBox(),
        team.boundingBox(),
      ]);
      if (rowBox === null || wordsBox === null || teamBox === null) throw new Error('not laid out');
      expect(wordsBox.x).toBeGreaterThanOrEqual(rowBox.x);
      expect(wordsBox.y).toBeGreaterThanOrEqual(rowBox.y);
      expect(wordsBox.x + wordsBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
      expect(wordsBox.y + wordsBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height);
      const apart =
        teamBox.x >= wordsBox.x + wordsBox.width ||
        teamBox.x + teamBox.width <= wordsBox.x ||
        teamBox.y >= wordsBox.y + wordsBox.height ||
        teamBox.y + teamBox.height <= wordsBox.y;
      expect(apart).toBe(true);
    });
  }

  test('a finished mission is a brick of its own in Done, and opens its result in Conductor', async ({
    page,
    request,
  }) => {
    const origin = await standIn(request);
    // It finished two days ago: on a Monday or a Tuesday, that was last week.
    const thisWeek = (await (await request.get('/api/v1/review')).json()) as {
      missions: { id: string }[];
    };
    const back = thisWeek.missions.some((item) => item.id === 'mission:m-3b55') ? 0 : 1;

    /** Checks its brick in the week's picture: told apart by its shape, and said in words for a screen reader. */
    const brick = async (week: Locator) => {
      await expect(week.getByRole('list', { name: /\b1 mission finished\b/ })).toBeVisible();
      await expect(week.getByText('1 mission', { exact: true })).toBeVisible();
    };

    // The overview lists only the week's newest few under its picture, so its link is looked for on the review.
    if (back === 0) {
      await open(page, '/');
      await brick(page.getByRole('region', { name: 'Done this week' }));
    }
    await open(page, back === 0 ? '/review' : '/review?back=1');
    await brick(
      page.getByRole('region', { name: back === 0 ? 'Finished this week' : 'Finished that week' }),
    );
    // It counts beside the weeks before it, and for the project its team worked on.
    await expect(
      page
        .getByRole('region', { name: 'How does this week sit beside my last four?' })
        .getByRole('img', { name: /^Missions: 1\b/ }),
    ).toBeVisible();
    const projects = page.getByRole('region', { name: 'What did I work on?' });
    await projects.getByRole('button', { name: 'Show as table' }).click();
    await expect(projects.getByRole('columnheader').last()).toHaveText('Missions');
    await expect(
      projects
        .getByRole('row', { name: /^atlas-cli / })
        .getByRole('cell')
        .last(),
    ).toHaveText('1');
    const result = page
      .getByRole('region', { name: /^Missions finished/ })
      .getByRole('link', { name: 'Lint rules', exact: true });
    await expect(result).toHaveAttribute('href', `${origin}/missions/m-3b55/result`);
    await checkStandInPage(await follow(result), 'Result', [['Mission', 'm-3b55']]);
  });

  test('a team is a tree of its agents, with its budgets, each a link into Conductor', async ({
    page,
    request,
  }) => {
    const origin = await standIn(request);
    await open(page, '/agents');
    const teams = page.getByRole('region', { name: 'Teams' });
    await expect(
      teams.getByText(/^Conductor: today \$4\.20 of \$25\.00 \(estimated\) · /),
    ).toBeVisible();
    // What Conductor says of itself leads to its front page.
    const front = teams.getByRole('link', { name: 'Open Conductor' });
    await expect(front).toHaveAttribute('href', `${origin}/`);
    await checkStandInPage(await follow(front), 'Front page', []);

    const team = teams.getByRole('article', { name: 'Payments retry' });
    await expect(team.getByRole('list', { name: 'Budgets' }).getByRole('listitem')).toHaveText([
      'Spend $2.40 of $10.00 (estimated)',
      'Tokens 1.2 M of 3 M',
      'Time 48 min of 90 min',
      'Agents 7 of 12',
      'Live agents 4 of 4',
      'Depth 3 of 4',
    ]);
    // The lead, the two it started, and the four they started, each list inside the one above it.
    const tree = team.getByRole('list', { name: 'Agents of Payments retry' });
    const level = (depth: number) => tree.locator(`:scope${' > li > ul'.repeat(depth - 1)} > li`);
    await expect(level(1)).toHaveCount(1);
    await expect(level(2)).toHaveCount(2);
    const names = (depth: number) => level(depth).locator(':scope > div .mono');
    await expect(names(1)).toHaveText(['lead']);
    await expect(names(2)).toHaveText(['refunds', 'ledger']);
    await expect(names(3)).toHaveText([
      'adapter-refunds',
      'retry-policy',
      'ledger-tests',
      'webhook-replay',
    ]);

    // A team ready to review counts as done only the agents its tree shows as done: its lead waits for the user.
    const docs = teams.getByRole('article', { name: 'Docs pass' });
    await expect(docs.getByText('1 of 2 agents done', { exact: true })).toBeVisible();
    const docsTree = docs.getByRole('list', { name: 'Agents of Docs pass' });
    await expect(docsTree.locator(':scope > li > div')).toContainText(['Waiting for you']);
    await expect(docsTree.locator(':scope > li > ul > li > div')).toContainText(['Done']);

    const mission = team.getByRole('link', { name: 'Open mission Payments retry' });
    await expect(mission).toHaveAttribute('href', `${origin}/missions/m-4c1e`);
    await checkStandInPage(await follow(mission), 'Mission', [['Mission', 'm-4c1e']]);

    const agent = tree.getByRole('link', { name: 'Open agent adapter-refunds' });
    await expect(agent).toHaveAttribute('href', `${origin}/missions/m-4c1e/agents/a-0c41`);
    await checkStandInPage(await follow(agent), 'Agent', [
      ['Mission', 'm-4c1e'],
      ['Agent', 'a-0c41'],
    ]);

    // What the team asks of the user waits with the sessions that wait, and is answered in Conductor.
    const waiting = page.getByRole('region', { name: 'Waiting for you' });
    // Dated by the newest ask, as its need is, and with the approval's deadline on the browser's clock.
    await expect(
      waiting.getByText(/^Conductor last asked \d+ minutes ago\. It is answered in Conductor\.$/),
    ).toBeVisible();
    await expect(
      waiting.getByText(/^Denied (tomorrow |on \S+ \S+ )?at \d{2}:\d{2} if unanswered\.$/),
    ).toBeVisible();
    const answer = waiting.getByRole('link', { name: 'Answer in Conductor for Payments retry' });
    await expect(answer).toHaveAttribute('href', `${origin}/attention/qu-042`);
    await checkStandInPage(await follow(answer), 'Waiting for you', [['Item', 'qu-042']]);

    // A team whose lead waits on a review or a budget waits there too, with its need's next step.
    await expect(waiting.getByRole('heading', { level: 3 })).toContainText([
      'waiting in Payments retry',
      'Docs pass is ready to review',
      'Fixture cleanup is held at its budget',
    ]);
    const result = waiting.getByRole('link', { name: 'Review result for Docs pass' });
    await expect(result).toHaveAttribute('href', `${origin}/missions/m-6a90/result`);
    await checkStandInPage(await follow(result), 'Result', [['Mission', 'm-6a90']]);
    const held = waiting.getByRole('link', { name: 'Open mission for Fixture cleanup' });
    await expect(held).toHaveAttribute('href', `${origin}/missions/m-7e02`);
    await checkStandInPage(await follow(held), 'Mission', [['Mission', 'm-7e02']]);
  });

  test('Send a team opens a new mission in Conductor, with a ref repo-pulse resolves', async ({
    page,
    request,
  }) => {
    const origin = await standIn(request);
    await open(page, '/');
    const lane = page.getByRole('region', { name: 'Need you' });

    // A project gone quiet offers it first.
    const quiet = lane.locator('[data-need="project-quiet:rowan-vale/homelab"]');
    const send = quiet.getByRole('link', { name: 'Send a team', exact: true });
    const asked = askedFor(await send.getAttribute('href'), origin);
    expect(asked.repo).toBe('rowan-vale/homelab');
    expect(asked.task).toMatch(/^Pick up homelab again: it has been quiet for \d+ weeks\.$/);
    await checkStandInPage(await follow(send), 'New mission', asked.details);
    expect(await needOfRef(request, asked.ref)).toMatchObject({
      id: 'project-quiet:rowan-vale/homelab',
      repo: asked.repo,
    });

    // A stalled mission offers it among its other steps.
    const title = 'Timezone fixes has stalled';
    await lane.getByRole('button', { name: `More for ${title}` }).click();
    const item = page.getByRole('menuitem', { name: 'Send a team' });
    const [tab] = await Promise.all([page.context().waitForEvent('page'), item.click()]);
    await tab.waitForLoadState();
    const takeOver = askedFor(tab.url(), origin);
    expect(takeOver.repo).toBe('rowan-vale/tinycron');
    expect(takeOver.task).toBe('Take over from the stalled mission Timezone fixes.');
    await checkStandInPage(tab, 'New mission', takeOver.details);
    expect(await needOfRef(request, takeOver.ref)).toMatchObject({
      id: 'mission-stalled:m-61b7',
      repo: takeOver.repo,
    });
  });

  test('the stand-in shows what it is asked for as text, never as markup', async ({
    page,
    request,
  }) => {
    const origin = await standIn(request);
    const asked = {
      repo: 'rowan-vale/<b>homelab</b>',
      task: 'Pick up <script>homelab</script> again & "soon"',
      source: 'repo-pulse',
      ref: "n'0'",
    };
    const query = Object.entries(asked)
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join('&');
    await page.goto(`${origin}/missions/new?${query}`);
    await expect(page.locator('dd')).toHaveText(Object.values(asked));
    await expect(page.locator('dd *')).toHaveCount(0);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Conductor's parts, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test('the teams and the set-aside dialog have nothing axe objects to', async ({
      page,
      request,
    }) => {
      await open(page, '/agents');
      await expect(page.getByRole('article', { name: 'Payments retry' })).toBeVisible();
      expect(await violations(page, { include: 'section[aria-labelledby="swarms"]' })).toEqual([]);

      await open(page, '/');
      const { needs } = (await (await request.get('/api/v1/needs')).json()) as {
        needs: { id: string; title: string }[];
      };
      const title = needs.find((need) => need.id === 'project-quiet:rowan-vale/homelab')?.title;
      if (title === undefined) throw new Error('the demo has no project gone quiet');
      await page.getByRole('button', { name: `More for ${title}` }).click();
      await page.getByRole('menuitem', { name: 'Set aside this project…' }).click();
      const dialog = page.getByRole('dialog', { name: 'Set aside homelab' });
      await expect(dialog).toBeVisible();
      expect(await violations(page, { include: 'dialog[open]', overlay: true })).toEqual([]);
      // Nothing is set aside: the demo is shared by every test.
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
    });
  });
}

/*
 * A repo-pulse whose Conductor stops. It is the built server, as the demo
 * is, run here so that the test can stop its stand-in: on invented data,
 * signed out of GitHub, with no folder scanned, no Claude Code sessions
 * read, no swarm file read and no token looked for.
 */

interface Closing {
  url: string;
  close: () => Promise<void>;
}

/** A request the stand-in was sent, as it notes it. */
interface Asked {
  method: string;
  authorization: 'none' | 'right' | 'wrong';
}

interface Built {
  startServer: (
    options: object,
  ) => Promise<Closing & { scheduler: { runSoon: (name: string) => Promise<void> } }>;
  defaultConfig: () => {
    scan: { roots: string[] };
    claude: { enabled: boolean };
    preflight: { enabled: boolean };
    conductor: { url: string; home: string };
  };
  GitHubSession: new (token: () => Promise<null>) => object;
  startFakeConductor: (options: { state: unknown }) => Promise<Closing & { requests: Asked[] }>;
  fakeConductorState: (now: Date) => unknown;
}

/** One module of the built server, which `pnpm build` leaves beside its sources. */
async function built<T>(file: string): Promise<T> {
  const dist = path.resolve(import.meta.dirname, '../packages/server/dist');
  return (await import(pathToFileURL(path.join(dist, file)).href)) as T;
}

async function builtServer(): Promise<Built> {
  return {
    ...(await built<Pick<Built, 'startServer'>>('server.js')),
    ...(await built<Pick<Built, 'defaultConfig'>>('config/schema.js')),
    ...(await built<Pick<Built, 'GitHubSession'>>('github/session.js')),
    ...(await built<Pick<Built, 'startFakeConductor'>>('conductor/fake.js')),
    ...(await built<Pick<Built, 'fakeConductorState'>>('conductor/fixture.js')),
  };
}

/** Words that would say Conductor's absence as a fault. */
const FAULT = /\b(error|fail(ed|s|ure)?|unreachable|could ?n[o']t|can(no|')t|unable to)\b/i;

test.describe('Conductor stopped', () => {
  let home = '';
  const closing: Closing[] = [];
  test.afterEach(async ({ page }) => {
    // The page holds the server's event stream open, which a server waits for when it closes.
    await page.close();
    for (const each of closing.splice(0).reverse()) await each.close();
    if (home !== '')
      await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    home = '';
  });

  test('says so calmly in one place, and every page shows what it last knew', async ({ page }) => {
    test.setTimeout(120_000);
    const server = await builtServer();
    home = await mkdtemp(path.join(tmpdir(), 'repo-pulse-e2e-'));
    const conductor = await server.startFakeConductor({
      state: server.fakeConductorState(new Date()),
    });
    closing.push(conductor);
    const config = server.defaultConfig();
    config.scan.roots = [];
    config.claude.enabled = false;
    config.preflight.enabled = false;
    config.conductor = { url: conductor.url, home };
    const app = await server.startServer({
      config,
      dataDir: ':memory:',
      version: 'e2e',
      port: 0,
      session: new server.GitHubSession(() => Promise.resolve(null)),
      conductor: {
        tokens: { read: () => Promise.resolve(null), forget: () => undefined },
        readManifest: () => Promise.resolve(null),
      },
    });
    closing.push(app);

    const state = async () =>
      (
        (await (await page.request.get(`${app.url}/api/v1/status`)).json()) as {
          conductor: { state: string } | null;
        }
      ).conductor?.state;
    await expect.poll(state, { timeout: 20_000 }).toBe('connected');
    // No token was looked for, so none was sent: only reads, with no Authorization.
    const { status } = (await (await page.request.get(`${app.url}/api/v1/conductor`)).json()) as {
      status: { tokenFrom: string };
    };
    expect(status.tokenFrom).toBe('none');
    expect(conductor.requests.length).toBeGreaterThan(0);
    expect(
      conductor.requests.filter(
        (asked) => asked.method !== 'GET' || asked.authorization !== 'none',
      ),
    ).toEqual([]);

    // After the sync time, behind a dot only the eye needs.
    const note = page.getByText(/^(· )?Conductor not connected$/);
    await open(page, `${app.url}/agents`);
    const team = page.getByRole('article', { name: 'Payments retry' });
    await expect(team.getByText(/^From Conductor, /)).toBeVisible();
    await expect(note).toHaveCount(0);

    // Conductor stops. Nothing answers at its address the next time it is read.
    await conductor.close();
    await expect(async () => {
      await app.scheduler.runSoon('conductor');
      expect(await state()).toBe('not-running');
    }).toPass({ timeout: 30_000, intervals: [1000, 2000, 5000] });

    // The page that is open says so without being told, and keeps the team as last known.
    await expect(note).toHaveCount(1);
    await expect(team.getByText(/^Last known, from Conductor, /)).toBeVisible();

    for (const view of VIEWS) {
      await open(page, `${app.url}${view.path}`);
      // Beside the sync time, once on every page, and never as an alert.
      await expect(note, view.path).toHaveCount(1);
      await expect(page.getByRole('banner').getByText(/Conductor not connected/)).toHaveCount(1);
      await expect(page.getByRole('alert').filter({ hasText: /Conductor/ })).toHaveCount(0);
      // Nor in other words, anywhere: no line names Conductor together with a fault.
      const lines = (await page.locator('body').innerText()).split('\n');
      expect(
        lines.filter((line) => line.includes('Conductor') && FAULT.test(line)),
        view.path,
      ).toEqual([]);
      await expect(page.getByRole('main').getByText(/not connected/i)).toHaveCount(
        view.path === '/settings' ? 1 : 0,
      );
    }

    // The settings page has the details, said as a state and not as a fault.
    const fact = page.locator('dt', { hasText: /^Conductor$/ }).locator('+ dd');
    await expect(fact.getByText('Not connected', { exact: true })).toBeVisible();
    await expect(fact.getByText(/^Nothing answers at its address/)).toBeVisible();
    await expect(fact.getByText(`At ${conductor.url}`)).toBeVisible();
  });
});
