// @vitest-environment jsdom
import { Copy } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '../test/render';
import { Button, IconButton, LinkButton } from './button';
import { Disc } from './disc';
import { Glyph } from './glyph';
import { Kbd } from './kbd';

describe('Glyph', () => {
  it('is hidden from screen readers beside a label, and named without one', () => {
    const { container } = render(
      <>
        <Glyph kind="ok" />
        <Glyph kind="fail" label="Failing" />
      </>,
    );
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByRole('img', { name: 'Failing' })).toBeDefined();
  });

  it('gives each state its own shape, and only work in flight moves', () => {
    const kinds = ['ok', 'warn', 'fail', 'run', 'wait', 'none'] as const;
    const { container } = render(
      <>
        {kinds.map((kind) => (
          <Glyph key={kind} kind={kind} />
        ))}
      </>,
    );
    const shapes = [...container.querySelectorAll('svg')].map((svg) => svg.innerHTML);
    expect(new Set(shapes).size).toBe(kinds.length);
    const moving = [...container.querySelectorAll('svg')].filter((svg) =>
      svg.classList.contains('animate-spin'),
    );
    expect(moving).toHaveLength(1);
  });
});

describe('Disc', () => {
  it('says how urgent it is in words as well as by its fill', () => {
    const { container } = render(<Disc urgency="now" kind="review-requested" />);
    expect(container.querySelector('span')?.getAttribute('title')).toBe('Now');
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('buttons', () => {
  it('are buttons that do not submit, and links that are links', () => {
    render(
      <>
        <Button icon={Copy}>Copy push command</Button>
        <LinkButton href="https://github.com/tidewater/harbor-web/pull/482/files" variant="primary">
          Review changes
        </LinkButton>
        <IconButton icon={Copy} label="Switch theme" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Copy push command' }).getAttribute('type')).toBe(
      'button',
    );
    expect(screen.getByRole('link', { name: 'Review changes' }).getAttribute('href')).toContain(
      '/pull/482/files',
    );
    expect(screen.getByRole('button', { name: 'Switch theme' })).toBeDefined();
  });
});

describe('Kbd', () => {
  it('marks a key as a key', () => {
    const { container } = render(<Kbd>J</Kbd>);
    expect(container.querySelector('kbd')?.textContent).toBe('J');
  });
});
