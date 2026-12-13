import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askSetAside,
  asideWords,
  closeSetAside,
  dayAfter,
  dayWords,
  giveFocusBack,
  type FocusBack,
} from './aside';

describe('the words for a break', () => {
  it('says the last day in short, whatever the clock', () => {
    expect(dayWords('2027-01-12')).toBe('12 Jan');
    expect(dayWords('2026-03-01')).toBe('1 Mar');
    expect(asideWords('2026-12-31')).toBe('Set aside until 31 Dec');
  });

  it('counts days on the calendar of the page, across months and years', () => {
    const evening = new Date(2026, 11, 20, 23, 30);
    expect(dayAfter(evening, 0)).toBe('2026-12-20');
    expect(dayAfter(evening, 14)).toBe('2027-01-03');
    expect(dayAfter(evening, 365)).toBe('2027-12-20');
  });
});

describe('where the keyboard goes when the dialog closes', () => {
  const project = { repo: 'fernhill-labs/quillmark', name: 'quillmark' };
  /** Something on the page that takes the keyboard, or that has left the page. */
  const place = (isConnected = true) => ({ isConnected, focus: vi.fn() });
  const as = (target: ReturnType<typeof place>) => target as unknown as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    closeSetAside();
    giveFocusBack();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('goes where what asked says, a timer later, when the page has caught up', () => {
    const more = place();
    const back = vi.fn<FocusBack>(() => as(more));
    askSetAside(project, back);
    closeSetAside();
    giveFocusBack();
    expect(back).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(back).toHaveBeenCalledOnce();
    expect(more.focus).toHaveBeenCalledOnce();
  });

  it('is given once, by the first close: the browser closing it after changes nothing', () => {
    const more = place();
    const back = vi.fn<FocusBack>(() => as(more));
    askSetAside(project, back);
    closeSetAside();
    closeSetAside();
    giveFocusBack();
    giveFocusBack();
    vi.runAllTimers();
    expect(back).toHaveBeenCalledOnce();
    expect(more.focus).toHaveBeenCalledOnce();
  });

  it('leaves the keyboard alone when nothing asked for it, or what it names has left the page', () => {
    const gone = place(false);
    askSetAside(project, () => as(gone));
    closeSetAside();
    giveFocusBack();
    vi.runAllTimers();
    expect(gone.focus).not.toHaveBeenCalled();

    const more = place();
    askSetAside(project, () => as(more));
    askSetAside(project);
    closeSetAside();
    giveFocusBack();
    vi.runAllTimers();
    expect(more.focus).not.toHaveBeenCalled();
  });
});
