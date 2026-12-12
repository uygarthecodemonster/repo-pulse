// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { act, fireEvent, render, screen, within } from '../test/render';
import { Chart, Figure, Hover, useMedia } from './chart';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Chart', () => {
  const chart = (
    <Chart
      id="chart-x"
      question="When do I commit?"
      answer="Mostly in the morning."
      table={{
        head: ['Hour', 'Commits'],
        rows: [
          ['09:00', 1200],
          ['10:00', 'None'],
        ],
      }}
    >
      <p>The picture</p>
    </Chart>
  );

  it('is a region named by the question it answers, with the answer in words', () => {
    render(chart);
    const region = screen.getByRole('region', { name: 'When do I commit?' });
    expect(within(region).getByText('Mostly in the morning.')).toBeDefined();
    expect(within(region).getByText('The picture')).toBeDefined();
    expect(within(region).queryByRole('table')).toBeNull();
  });

  it('shows the same numbers as a table, and the picture again', async () => {
    // The test browser lays nothing out, so the picture's height is given here.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(176);
    render(chart);
    const toggle = screen.getByRole('button', { name: 'Show as table' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(toggle);

    expect(screen.queryByText('The picture')).toBeNull();
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Hour', 'Commits']);
    expect(within(table).getByRole('rowheader', { name: '09:00' })).toBeDefined();
    expect(within(table).getByRole('cell', { name: '1,200' })).toBeDefined();
    expect(within(table).getByRole('cell', { name: 'None' })).toBeDefined();

    // The table takes the room the picture had, so nothing around the chart moves.
    expect(table.parentElement?.style.height).toBe('176px');
    // A long table scrolls inside that room, so the keyboard can get to it.
    const box = screen.getByRole('group', { name: 'When do I commit? As a table' });
    expect(box.tabIndex).toBe(0);
    expect(box).toBe(table.parentElement);

    const back = screen.getByRole('button', { name: 'Show as chart' });
    expect(back.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(back);
    expect(screen.getByText('The picture')).toBeDefined();
  });

  it('offers no table for a chart that is one number', () => {
    render(
      <Chart id="chart-y" question="How long?" answer="Three hours.">
        <Figure value="3 hours" unit="typical" />
      </Chart>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('3 hours')).toBeDefined();
    expect(screen.getByText('typical')).toBeDefined();
  });
});

describe('Hover', () => {
  it('shows the value of the mark under the pointer, and nothing away from a mark', () => {
    render(
      <Hover>
        <div data-tip="18 commits, week of 5 Oct">
          <span>bar</span>
        </div>
        <span>gap</span>
      </Hover>,
    );
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.pointerMove(screen.getByText('bar'), { clientX: 40, clientY: 30 });
    expect(screen.getByRole('tooltip').textContent).toBe('18 commits, week of 5 Oct');

    fireEvent.pointerMove(screen.getByText('gap'));
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.pointerMove(screen.getByText('bar'));
    fireEvent.pointerLeave(screen.getByText('bar').parentElement?.parentElement as Element);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('useMedia', () => {
  it('is false where the window has no media queries', () => {
    expect(renderHook(() => useMedia('(max-width: 719px)')).result.current).toBe(false);
  });

  it('follows the media query', () => {
    let matches = true;
    let changed: () => void = () => undefined;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, listener: () => void) => {
        changed = listener;
      },
      removeEventListener: vi.fn(),
    }));
    const { result, unmount } = renderHook(() => useMedia('(max-width: 719px)'));
    expect(result.current).toBe(true);
    act(() => {
      matches = false;
      changed();
    });
    expect(result.current).toBe(false);
    unmount();
  });
});
