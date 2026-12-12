// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '../test/render';
import { PULL, shell } from './shell.test-support';

const open = vi.fn();
const palette = () => screen.findByRole('combobox');
const options = () => screen.getAllByRole('option').map((option) => option.textContent);
const selected = () =>
  screen.getAllByRole('option').find((option) => option.getAttribute('aria-selected') === 'true')
    ?.textContent;

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('open', open);
});
afterEach(() => {
  open.mockClear();
  vi.unstubAllGlobals();
});

describe('the palette', () => {
  it('opens on Ctrl+K with the views and the repositories, and closes on the same key', async () => {
    shell();
    expect(screen.queryByRole('combobox')).toBeNull();
    const event = fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    // The browser's own use of the key is cancelled.
    expect(event).toBe(false);
    expect(document.activeElement).toBe(await palette());
    await waitFor(() => {
      expect(options()).toEqual([
        'OverviewView',
        'RepositoriesView',
        'SettingsView',
        'harbor-webtidewaterRepository',
        'atlas-clirowan-valeRepository',
      ]);
    });

    fireEvent.keyDown(document.body, { key: 'K', metaKey: true });
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('opens from its button, and from inside a field of the page', async () => {
    shell('/repos');
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to a repository, a pull request or a view' }),
    );
    fireEvent(screen.getByRole('dialog', { name: 'Go to' }), new Event('close'));
    expect(screen.queryByRole('combobox')).toBeNull();

    fireEvent.keyDown(screen.getByLabelText('A field of the page'), { key: 'k', ctrlKey: true });
    expect(await palette()).toBeDefined();
  });

  it('goes to the repository that was typed, on Enter', async () => {
    shell();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    await userEvent.type(await palette(), 'atl');
    await waitFor(() => {
      expect(options()).toEqual(['atlas-clirowan-valeRepository']);
    });
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'The page of rowan-vale/atlas-cli' })).toBeDefined();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('moves through the list with the arrows, around its ends, and names the selected place', async () => {
    shell();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    const field = await palette();
    await waitFor(() => {
      expect(options()).toHaveLength(5);
    });
    expect(selected()).toBe('OverviewView');
    await userEvent.keyboard('{ArrowDown}');
    expect(selected()).toBe('RepositoriesView');
    expect(field.getAttribute('aria-activedescendant')).toBe('jump-view:/repos');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(selected()).toBe('atlas-clirowan-valeRepository');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(screen.getByRole('heading', { name: 'The repositories' })).toBeDefined();
  });

  it('opens a pull request on GitHub in a new tab, and says so', async () => {
    shell();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    await userEvent.type(await palette(), '412');
    const option = await screen.findByRole('option', { name: /Cache the tide tables/ });
    expect(within(option).getByText(', opens on GitHub')).toBeDefined();
    await userEvent.click(option);
    expect(open).toHaveBeenCalledWith(PULL.url, '_blank', 'noopener,noreferrer');
    expect(screen.getByRole('heading', { name: 'The overview' })).toBeDefined();
  });

  it('says what it knows when nothing is called what was typed', async () => {
    shell();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    await userEvent.type(await palette(), 'zzz');
    expect(screen.getByText(/^Nothing is called that\./)).toBeDefined();
    expect(screen.queryByRole('option')).toBeNull();
    await userEvent.keyboard('{Enter}{ArrowDown}');
    expect(screen.getByRole('combobox')).toBeDefined();
  });

  it('opens the list of shortcuts, which it also knows', async () => {
    shell();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    await userEvent.type(await palette(), 'keyb{Enter}');
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' }).hasAttribute('open')).toBe(
      true,
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
