// @vitest-environment jsdom
import type { SyncStatus } from '@repo-pulse/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeServer, renderPage, screen } from '../test/render';
import { describeBudget, Footer } from './footer';

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const RESET = '2026-03-12T15:40:00.000Z';
const status = (changes: Partial<SyncStatus> = {}): SyncStatus => ({
  state: 'idle',
  lastSyncAt: '2026-03-12T14:59:46.000Z',
  retryAt: null,
  problem: null,
  budgets: [{ resource: 'graphql', limit: 5000, remaining: 4000, resetAt: RESET }],
  tasks: [],
  conductor: null,
  ...changes,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('describeBudget', () => {
  it('says what is left of the limit and when it is refilled', () => {
    const budget = describeBudget(status());
    expect(budget).toMatchObject({
      text: `4,000 of 5,000 GitHub requests left, refilled at ${CLOCK.format(new Date(RESET))}`,
      limited: false,
    });
    expect(budget?.used).toBeCloseTo(0.2);
  });

  it('takes the allowance closest to its limit, whatever its size', () => {
    const budget = describeBudget(
      status({
        budgets: [
          { resource: 'graphql', limit: 5000, remaining: 4000, resetAt: RESET },
          { resource: 'core', limit: 60, remaining: 6, resetAt: RESET },
          { resource: 'search', limit: 0, remaining: 0, resetAt: RESET },
        ],
      }),
    );
    expect(budget?.text).toMatch(/^6 of 60 GitHub requests left/);
    expect(budget?.used).toBeCloseTo(0.9);
  });

  it('says so when the limit is reached', () => {
    const budget = describeBudget(
      status({
        state: 'rate-limited',
        budgets: [{ resource: 'graphql', limit: 5000, remaining: 0, resetAt: RESET }],
      }),
    );
    expect(budget).toMatchObject({ used: 1, limited: true });
    expect(budget?.text).toMatch(
      /^GitHub limit reached: 0 of 5,000 GitHub requests left, refilled at /,
    );
  });

  it('says that GitHub was not asked yet, and nothing before the status is known', () => {
    expect(describeBudget(status({ budgets: [] }))).toEqual({
      text: 'GitHub has not been asked for anything yet',
      used: null,
      limited: false,
    });
    expect(describeBudget(undefined)).toBeNull();
  });
});

describe('Footer', () => {
  it('shows the budget as words and a bar, and the version that is running', async () => {
    fakeServer({
      '/api/v1/status': status(),
      '/api/v1/meta': { name: 'repo-pulse', version: '1.2.3', contract: 1, lastSyncAt: null },
    });
    const { container } = renderPage(<Footer onHelp={vi.fn()} />);
    expect(await screen.findByText(/^4,000 of 5,000 GitHub requests left/)).toBeDefined();
    expect(await screen.findByText('repo-pulse 1.2.3')).toBeDefined();
    expect(
      container.querySelector<HTMLElement>('[aria-hidden] > .bg-series-other')?.style.width,
    ).toBe('20%');
    // An allowance that is being used is not a problem: no warning mark.
    expect(container.querySelector('svg')).toBeNull();
  });

  it('marks a reached limit with more than a colour, and draws no bar before GitHub was asked', async () => {
    fakeServer({
      '/api/v1/status': status({
        state: 'rate-limited',
        budgets: [{ resource: 'graphql', limit: 5000, remaining: 0, resetAt: RESET }],
      }),
    });
    const first = renderPage(<Footer onHelp={vi.fn()} />);
    expect(await screen.findByText(/^GitHub limit reached/)).toBeDefined();
    expect(first.container.querySelector('svg')).not.toBeNull();
    first.unmount();

    fakeServer({ '/api/v1/status': status({ budgets: [] }) });
    const { container } = renderPage(<Footer onHelp={vi.fn()} />);
    expect(await screen.findByText('GitHub has not been asked for anything yet')).toBeDefined();
    expect(container.querySelector('.bg-series-other')).toBeNull();
  });
});
