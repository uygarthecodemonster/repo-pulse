// @vitest-environment jsdom
import type { Preflight } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderPage, screen, within } from '../test/render';
import { Findings, INSTALL_PREFLIGHT } from './findings';
import { clone, cloneFindings, finding, secret } from './repo.test-support';

const NOW = new Date('2026-03-12T15:00:00.000Z');
const ready = (clones: Preflight['clones']): Preflight => ({
  state: 'ready',
  version: '0.3.0',
  clones,
});
const block = () => within(screen.getByRole('region', { name: 'Before you commit' }));
const dirty = clone({ changed: 2 });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what preflight found, on a repository’s page', () => {
  it('lists the findings file by file, each with the way to its line', () => {
    const found = cloneFindings([
      secret(),
      finding(),
      finding({
        rule: 'PF005',
        severity: 'warning',
        line: 58,
        message: "Debug output 'print'",
        fix: null,
      }),
      finding({
        rule: 'PF007',
        severity: 'info',
        path: 'data/dump.bin',
        line: null,
        message: 'Large file (12 MB)',
        fix: null,
      }),
    ]);
    renderPage(<Findings preflight={ready([found])} clones={[dirty]} now={NOW} />);
    expect(block().getByText('4')).toBeDefined();
    expect(block().getByText('preflight 0.3.0')).toBeDefined();
    expect(
      block().getByText('1 secret, 3 other findings in the uncommitted changes'),
    ).toBeDefined();
    // The files, in order, and under each what was found there.
    expect(block().getByText('config/deploy.env')).toBeDefined();
    expect(block().getByText('src/orders.py')).toBeDefined();
    expect(block().getByText('data/dump.bin')).toBeDefined();
    expect(block().getByText('Secret:').parentElement?.textContent).toBe(
      'Secret: AWS access key ID detected',
    );
    expect(block().getByText('Remove the secret and load it from the environment.')).toBeDefined();
    // Each severity has its own sign, with its name for a screen reader.
    expect(
      block()
        .getAllByRole('img')
        .map((glyph) => glyph.getAttribute('aria-label')),
    ).toEqual(['error', 'error', 'warning', 'info']);
    expect(
      block()
        .getByRole('link', { name: 'Open config/deploy.env at line 3 in the editor' })
        .getAttribute('href'),
    ).toBe('vscode://file//home/rowan/code/harbor-api/config/deploy.env:3');
    expect(
      block().getByRole('link', { name: 'Open data/dump.bin in the editor' }).textContent,
    ).toBe('open');
    expect(block().getByText('4m')).toBeDefined();
  });

  it('says so when the uncommitted changes are fine, or could not be checked', () => {
    const first = renderPage(
      <Findings preflight={ready([cloneFindings([])])} clones={[dirty]} now={NOW} />,
    );
    expect(block().getByText('Nothing found in the uncommitted changes.')).toBeDefined();
    first.unmount();
    renderPage(
      <Findings preflight={ready([cloneFindings([], { ok: false })])} clones={[dirty]} now={NOW} />,
    );
    expect(block().getByText('preflight could not check this folder.')).toBeDefined();
  });

  it('names the folder of each check when the repository has several clones', () => {
    const other = '/home/rowan/code/harbor-api-2';
    renderPage(
      <Findings
        preflight={ready([cloneFindings([finding()]), cloneFindings([], { clone: other })])}
        clones={[dirty, clone({ path: other, changed: 1 })]}
        now={NOW}
      />,
    );
    expect(block().getByText('/home/rowan/code/harbor-api')).toBeDefined();
    expect(block().getByText(other)).toBeDefined();
  });

  it('says whether there is anything to check when nothing was', () => {
    const first = renderPage(<Findings preflight={ready([])} clones={[clone()]} now={NOW} />);
    expect(block().getByText('Nothing uncommitted to check.')).toBeDefined();
    first.unmount();
    renderPage(<Findings preflight={ready([])} clones={[clone({ staged: 1 })]} now={NOW} />);
    expect(
      block().getByText('The uncommitted changes here are waiting for their turn to be checked.'),
    ).toBeDefined();
  });

  it('says that preflight is not installed, and offers the command that installs it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderPage(
      <Findings
        preflight={{ state: 'not-installed', version: null, clones: [] }}
        clones={[dirty]}
        now={NOW}
      />,
    );
    expect(block().getByText(/preflight is not installed/)).toBeDefined();
    expect(block().queryByText(/^preflight \d/)).toBeNull();
    await userEvent.click(
      block().getByRole('button', { name: 'Copy the command that installs preflight' }),
    );
    expect(writeText).toHaveBeenCalledWith(INSTALL_PREFLIGHT);
  });

  it('says so when it is turned off, or was not looked for yet', () => {
    const first = renderPage(
      <Findings
        preflight={{ state: 'off', version: null, clones: [] }}
        clones={[dirty]}
        now={NOW}
      />,
    );
    expect(block().getByText(/turned off in the configuration/)).toBeDefined();
    first.unmount();
    renderPage(
      <Findings
        preflight={{ state: 'unknown', version: null, clones: [] }}
        clones={[dirty]}
        now={NOW}
      />,
    );
    expect(block().getByText('preflight has not been looked for yet.')).toBeDefined();
  });
});
