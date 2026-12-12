// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../test/render';
import { Dialog } from './dialog';
import { Menu, MenuChoice, MenuItem, MenuLabel, MenuSeparator } from './menu';
import { Tip, TooltipProvider } from './tooltip';

describe('Menu', () => {
  it('opens from its button and runs the chosen item', async () => {
    const onSelect = vi.fn();
    render(
      <Menu trigger={<button type="button">More</button>}>
        <MenuLabel>Snooze</MenuLabel>
        <MenuItem icon={Copy} onSelect={onSelect}>
          Until tomorrow
        </MenuItem>
        <MenuSeparator />
        <MenuChoice chosen onSelect={() => undefined}>
          Dark
        </MenuChoice>
      </Menu>,
    );
    expect(screen.queryByRole('menu')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Dark' }).getAttribute('aria-checked'),
    ).toBe('true');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Until tomorrow' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('can be used from the keyboard alone', async () => {
    const onSelect = vi.fn();
    render(
      <Menu trigger={<button type="button">More</button>}>
        <MenuItem onSelect={() => undefined}>Until tomorrow</MenuItem>
        <MenuItem onSelect={onSelect}>Dismiss</MenuItem>
      </Menu>,
    );
    screen.getByRole('button', { name: 'More' }).focus();
    await userEvent.keyboard('{Enter}{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('Tip', () => {
  it('shows more about its child on keyboard focus', async () => {
    render(
      <TooltipProvider>
        <Tip text="12 March 2026, 15:00">
          <button type="button">3d</button>
        </Tip>
      </TooltipProvider>,
    );
    expect(screen.queryByRole('tooltip')).toBeNull();
    await userEvent.tab();
    expect(screen.getByRole('tooltip').textContent).toBe('12 March 2026, 15:00');
  });

  it('is only its child when there is nothing more to say', () => {
    render(
      <Tip text={null}>
        <button type="button">3d</button>
      </Tip>,
    );
    expect(screen.getByRole('button', { name: '3d' })).toBeDefined();
  });
});

describe('Dialog', () => {
  function Example() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
        >
          Open
        </button>
        <Dialog
          open={open}
          label="Shortcuts"
          onClose={() => {
            setOpen(false);
          }}
        >
          <p>Inside</p>
        </Dialog>
      </>
    );
  }

  it('holds nothing until it is opened, and closes on a click beside it', async () => {
    render(<Example />);
    const dialog = screen.getByLabelText('Shortcuts');
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(screen.queryByText('Inside')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(dialog.hasAttribute('open')).toBe(true);

    // A click inside it changes nothing.
    await userEvent.click(screen.getByText('Inside'));
    expect(dialog.hasAttribute('open')).toBe(true);
    // A click on the dialog element itself is a click on the dimmed page around it.
    fireEvent.click(dialog);
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(screen.queryByText('Inside')).toBeNull();
  });

  it('follows the browser when it closes the dialog itself, as on Escape', async () => {
    render(<Example />);
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = screen.getByLabelText<HTMLDialogElement>('Shortcuts');
    dialog.close();
    await screen.findByRole('button', { name: 'Open' });
    expect(screen.queryByText('Inside')).toBeNull();
  });
});
