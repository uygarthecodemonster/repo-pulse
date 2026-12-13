// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '../test/render';
import { press, shell, VIEWS } from './shell.test-support';
import { shortcutGroups } from './shortcuts';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('the keys that work everywhere', () => {
  it('show the list of shortcuts on ?, grouped by where each key works', async () => {
    shell();
    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).toBeNull();
    press('?', 0);
    const list = within(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }));
    expect(list.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual([
      'Everywhere',
      'Overview and a repository’s page',
      'Repositories',
    ]);
    const everywhere = within(list.getByRole('region', { name: 'Everywhere' }));
    expect(everywhere.getAllByRole('term').map((term) => term.textContent)).toEqual([
      'Go to a repository, a pull request or a view',
      'Go to Overview',
      'Go to Repositories',
      'Go to Settings',
      'Show this list',
      'Close a list like this one',
    ]);
    expect(everywhere.getAllByRole('definition')[2]?.textContent).toBe('GthenR');

    await userEvent.click(list.getByRole('button', { name: 'Close the list' }));
    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).toBeNull();
  });

  it('can be scrolled with the keyboard when the list is longer than the window', async () => {
    shell();
    press('?', 0);
    const all = within(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).getByRole(
      'group',
      { name: 'Every shortcut' },
    );
    // After the button that closes the list, Tab reaches the list itself: the arrow keys then scroll it.
    await userEvent.tab();
    expect(document.activeElement).toBe(all);
    expect(all.contains(screen.getByRole('region', { name: 'Repositories' }))).toBe(true);
  });

  it('show the same list from the button under every view', async () => {
    shell();
    await userEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }).hasAttribute('open')).toBe(
      true,
    );
  });

  it('go to a view on G and then its key', () => {
    shell();
    expect(press('g', 1000).defaultPrevented).toBe(true);
    expect(press('r', 1400).defaultPrevented).toBe(true);
    expect(screen.getByRole('heading', { name: 'The repositories' })).toBeDefined();
    press('g', 2000);
    press(',', 2100);
    expect(screen.getByRole('heading', { name: 'The settings' })).toBeDefined();
  });

  it('forget the G after a moment, after another key, and with Ctrl held', () => {
    shell();
    press('g', 1000);
    expect(press('r', 2600).defaultPrevented).toBe(false);
    press('g', 3000);
    press('x', 3100);
    press('r', 3200);
    fireEvent.keyDown(document.body, { key: 'g', ctrlKey: true });
    press('r', 3300);
    expect(screen.getByRole('heading', { name: 'The overview' })).toBeDefined();
  });

  it('are left alone while typing in a field', () => {
    shell('/repos');
    const field = screen.getByLabelText('A field of the page');
    press('?', 0, field);
    press('g', 100, field);
    press('o', 200, field);
    expect(screen.queryByRole('heading', { name: 'Keyboard shortcuts' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'The repositories' })).toBeDefined();
  });

  it('name the palette’s key as it is on this kind of machine', () => {
    const keys = (mac: boolean) => shortcutGroups(VIEWS, mac)[0]?.shortcuts[0]?.keys;
    expect(keys(false)).toEqual(['Ctrl K']);
    expect(keys(true)).toEqual(['⌘K']);
  });
});
