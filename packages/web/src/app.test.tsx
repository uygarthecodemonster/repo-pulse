// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { App } from './app';
import { render, screen } from './test/render';

describe('App', () => {
  it('shows the name of the product', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('repo-pulse');
  });
});
