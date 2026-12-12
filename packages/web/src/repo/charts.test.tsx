// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderPage, screen } from '../test/render';
import { CiHistory, CommitWeeks } from './charts';
import { ciRun } from './repo.test-support';

const NOW = new Date(2026, 2, 12, 15, 0);

describe('CiHistory', () => {
  /** Runs with these durations, given oldest first, as the chart draws them. */
  const runs = (...seconds: number[]) =>
    seconds.map((durationSeconds, index) => ciRun(index + 1, { durationSeconds })).reverse();

  it('draws how long the runs took and says in words what the picture shows', () => {
    const { container } = renderPage(
      <CiHistory
        now={NOW}
        runs={[ciRun(9, { state: 'failing', durationSeconds: 412 }), ...runs(300, 310, 320)]}
      />,
    );
    expect(screen.getByText('How long do runs take?')).toBeDefined();
    expect(screen.getByText('Typically 5m 15s, latest 6m 52s.')).toBeDefined();
    const chart = screen.getByRole('img', {
      name: '4 runs, oldest first; typically 5m 15s; the latest took 6m 52s; 1 failed.',
    });
    // One bar per run, and a second mark under the failed one, so it is not told by colour alone.
    expect(chart.querySelectorAll('rect')).toHaveLength(5);
    expect(chart.querySelectorAll('rect.fill-fail')).toHaveLength(2);
    expect(container.querySelector('title')?.textContent).toBe('5m 0s');
  });

  it('names the trend once there are enough runs to see one', () => {
    renderPage(<CiHistory now={NOW} runs={runs(100, 100, 100, 150, 160, 170)} />);
    expect(screen.getByText('Runs are getting slower.')).toBeDefined();
  });

  it('lists the newest eight runs, each with its result in words, linked to the run', () => {
    renderPage(
      <CiHistory
        now={NOW}
        runs={[
          ciRun(12, {
            state: 'running',
            durationSeconds: null,
            branch: 'feat/retry',
            workflow: 'Integration',
          }),
          ciRun(11, { state: 'failing', branch: null }),
          ...runs(1, 2, 3, 4, 5, 6, 7, 8),
        ]}
      />,
    );
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent.replace(/\s+/g, ' '));
    expect(rows).toHaveLength(8);
    expect(rows[0]).toContain('Running');
    expect(rows[0]).toContain('Integration on feat/retry');
    expect(rows[1]).toContain('Failed');
    expect(rows[1]).toContain('3m 20s');
    expect(rows[2]).toContain('Passed');
    expect(screen.getAllByRole('link')[0]?.getAttribute('href')).toBe(
      'https://github.com/tidewater/harbor-api/actions/runs/12',
    );
  });

  it('draws no chart from a single run, and says why there is nothing at all', () => {
    const one = renderPage(<CiHistory now={NOW} runs={[ciRun(1)]} />);
    expect(screen.queryByRole('img', { name: /oldest first/ })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    one.unmount();

    renderPage(<CiHistory now={NOW} runs={[]} />);
    expect(screen.getByText('No workflow run has been read for this repository.')).toBeDefined();
  });
});

describe('CommitWeeks', () => {
  it('draws a bar for each week with commits, and nothing for a week without', () => {
    renderPage(<CommitWeeks now={NOW} weeks={[0, 3, 0, 0, 14, 0, 0, 0, 0, 2, 0, 5]} />);
    const chart = screen.getByRole('img', {
      name: '24 commits of yours in 12 weeks, week by week: 0, 3, 0, 0, 14, 0, 0, 0, 0, 2, 0, 5.',
    });
    expect(chart.querySelectorAll('rect')).toHaveLength(4);
    expect(screen.getByText('24 commits in 12 weeks, 14 in the busiest.')).toBeDefined();
    expect(screen.getByText('This week')).toBeDefined();
    expect(chart.querySelector('rect:last-of-type title')?.textContent).toMatch(
      /^Week of .*9.*: 5 commits$/,
    );
  });

  it('says so when there is nothing to draw', () => {
    renderPage(<CommitWeeks now={NOW} weeks={Array.from({ length: 12 }, () => 0)} />);
    expect(screen.getByText('No commit of yours in the last 12 weeks.')).toBeDefined();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
