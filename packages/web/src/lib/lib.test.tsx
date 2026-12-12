// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '../test/render';
import { copyText, runAction } from './actions';
import { useKeys } from './keys';
import { useNow } from './now';
import { isCalm, restoreChoices, setCalm, setTheme, themeChoice, useCalm, useTheme } from './theme';
import { dismissToast, showToast, useToast } from './toast';

function ToastText() {
  const toast = useToast();
  return (
    <p>
      {toast === null ? 'none' : `${toast.text}|${toast.code ?? ''}|${toast.action?.label ?? ''}`}
    </p>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  dismissToast();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
  delete document.documentElement.dataset['calm'];
});

describe('toasts', () => {
  it('show one line that leaves by itself, and later ones replace earlier ones', () => {
    render(<ToastText />);
    expect(screen.getByText('none')).toBeDefined();
    act(() => {
      showToast({ text: 'First' });
      showToast({ text: 'Copied', code: 'git push' });
    });
    expect(screen.getByText('Copied|git push|')).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByText('none')).toBeDefined();
  });

  it('stay longer when something can be undone', () => {
    render(<ToastText />);
    act(() => {
      showToast({ text: 'Snoozed', action: { label: 'Undo', run: () => undefined } });
      vi.advanceTimersByTime(6000);
    });
    expect(screen.getByText('Snoozed||Undo')).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('none')).toBeDefined();
  });
});

describe('actions', () => {
  const clipboard = (writeText: (text: string) => Promise<void>) => {
    vi.stubGlobal('navigator', { clipboard: { writeText } });
  };

  it('copies a command and confirms it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    clipboard(writeText);
    render(<ToastText />);
    await act(async () => {
      expect(await copyText('git push')).toBe(true);
    });
    expect(writeText).toHaveBeenCalledWith('git push');
    expect(screen.getByText('Copied|git push|')).toBeDefined();
  });

  it('shows the command when the browser refuses to copy', async () => {
    clipboard(() => Promise.reject(new Error('denied')));
    render(<ToastText />);
    await act(async () => {
      expect(await copyText('git push')).toBe(false);
    });
    expect(screen.getByText('Could not copy. Select it here:|git push|')).toBeDefined();
  });

  it('opens a link in a new tab that cannot reach back, and an editor link in place', () => {
    const open = vi.fn();
    const assign = vi.fn();
    vi.stubGlobal('open', open);
    vi.stubGlobal('location', { assign });
    const writeText = vi.fn(() => Promise.resolve());
    clipboard(writeText);

    runAction({
      label: 'Review changes',
      method: 'link',
      target: 'https://github.com/a/b/pull/1/files',
    });
    expect(open).toHaveBeenCalledWith(
      'https://github.com/a/b/pull/1/files',
      '_blank',
      'noopener,noreferrer',
    );
    runAction({ label: 'Open in editor', method: 'editor', target: 'vscode://file/code/x' });
    expect(assign).toHaveBeenCalledWith('vscode://file/code/x');
    runAction({ label: 'Copy push command', method: 'copy', target: 'git push' });
    expect(writeText).toHaveBeenCalledWith('git push');
  });
});

describe('the theme', () => {
  function Choice() {
    return (
      <p>
        {useTheme()} {String(useCalm())}
      </p>
    );
  }

  it('follows the system until one is picked, and remembers the pick', () => {
    render(<Choice />);
    expect(themeChoice()).toBe('system');
    act(() => {
      setTheme('dark');
    });
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('repo-pulse.theme')).toBe('dark');
    expect(screen.getByText('dark false')).toBeDefined();
    act(() => {
      setTheme('system');
    });
    expect(document.documentElement.dataset['theme']).toBeUndefined();
    expect(localStorage.getItem('repo-pulse.theme')).toBeNull();
  });

  it('has a calm switch that is remembered too', () => {
    render(<Choice />);
    act(() => {
      setCalm(true);
    });
    expect(isCalm()).toBe(true);
    expect(screen.getByText('system true')).toBeDefined();
    act(() => {
      setCalm(false);
    });
    expect(localStorage.getItem('repo-pulse.calm')).toBeNull();
  });

  it('restores earlier choices and ignores anything else in storage', () => {
    localStorage.setItem('repo-pulse.theme', 'light');
    localStorage.setItem('repo-pulse.calm', 'true');
    restoreChoices();
    expect([themeChoice(), isCalm()]).toEqual(['light', true]);

    delete document.documentElement.dataset['theme'];
    localStorage.setItem('repo-pulse.theme', 'neon');
    restoreChoices();
    expect(themeChoice()).toBe('system');
  });

  it('still works for this visit when storage is turned off', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    restoreChoices();
    setTheme('dark');
    setCalm(true);
    expect([themeChoice(), isCalm()]).toEqual(['dark', true]);
    setTheme('system');
  });
});

describe('useNow', () => {
  it('moves on at its interval', () => {
    vi.setSystemTime(new Date('2026-03-12T15:00:00Z'));
    function Clock() {
      return <p>{useNow(1000).toISOString()}</p>;
    }
    render(<Clock />);
    expect(screen.getByText('2026-03-12T15:00:00.000Z')).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('2026-03-12T15:00:01.000Z')).toBeDefined();
  });
});

describe('useKeys', () => {
  function Keys({ onKey, enabled }: { onKey: (key: string) => boolean; enabled?: boolean }) {
    useKeys((event) => onKey(event.key), enabled);
    return <input aria-label="Filter" />;
  }

  it('hears keys pressed on the page, and stops the browser when one was used', () => {
    const onKey = vi.fn((key: string) => key === 'j');
    render(<Keys onKey={onKey} />);
    expect(fireEvent.keyDown(document.body, { key: 'j' })).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: 'x' })).toBe(true);
    expect(onKey.mock.calls).toEqual([['j'], ['x']]);
  });

  it('leaves text typed into a field alone', () => {
    const onKey = vi.fn(() => true);
    render(<Keys onKey={onKey} />);
    fireEvent.keyDown(screen.getByLabelText('Filter'), { key: 'j' });
    expect(onKey).not.toHaveBeenCalled();
  });

  it('can be turned off', () => {
    const onKey = vi.fn(() => true);
    render(<Keys onKey={onKey} enabled={false} />);
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(onKey).not.toHaveBeenCalled();
  });
});
