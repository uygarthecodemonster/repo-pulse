import { describe, expect, it } from 'vitest';
import css from './tokens.css?raw';

/*
 * DIRECTION.md promises a contrast for every pair of colours that can meet.
 * This reads the tokens as the page gets them and checks each promise with
 * the WCAG 2 formula, in both themes.
 */

type Theme = 'light' | 'dark';
const tokens: Record<Theme, Record<string, string>> = { light: {}, dark: {} };
for (const match of css.matchAll(
  /--([a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\s*\)/g,
)) {
  const [, name, light, dark] = match;
  if (name === undefined || light === undefined || dark === undefined) continue;
  tokens.light[name] = light;
  tokens.dark[name] = dark;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

const SURFACES = ['bg', 'bg-surface', 'bg-inset', 'bg-hover', 'bg-selected'];
const STATES = ['ok', 'warn', 'fail', 'run'];
const THEMES: Theme[] = ['light', 'dark'];

/** The lowest contrast among every pairing of the two lists of token names. */
function lowest(theme: Theme, fronts: string[], backs: string[]): number {
  const of = (name: string) => {
    const value = tokens[theme][name];
    if (value === undefined) throw new Error(`No token called ${name}`);
    return value;
  };
  return Math.min(...fronts.flatMap((front) => backs.map((back) => contrast(of(front), of(back)))));
}

describe('the tokens', () => {
  it('are all read from the file', () => {
    expect(Object.keys(tokens.light)).toHaveLength(Object.keys(tokens.dark).length);
    expect(Object.keys(tokens.light).length).toBeGreaterThanOrEqual(30);
  });

  describe.each(THEMES)('in the %s theme', (theme) => {
    it('give primary text at least 7:1 on every surface', () => {
      expect(lowest(theme, ['fg'], SURFACES)).toBeGreaterThanOrEqual(7);
    });

    it('give secondary text at least 4.5:1 on every surface', () => {
      expect(lowest(theme, ['fg-muted'], SURFACES)).toBeGreaterThanOrEqual(4.5);
    });

    it('give every state glyph at least 3:1 on every surface', () => {
      const glyphs = [...STATES.map((state) => `st-${state}`), 'st-none'];
      expect(lowest(theme, glyphs, SURFACES)).toBeGreaterThanOrEqual(3);
    });

    it('give every state text at least 4.5:1 on every surface', () => {
      const texts = STATES.map((state) => `st-${state}-fg`);
      expect(lowest(theme, texts, SURFACES)).toBeGreaterThanOrEqual(4.5);
    });

    it('keep text readable on a full state tint, which is harder than any zone ground', () => {
      for (const state of STATES) {
        const tint = [`st-${state}-bg`];
        expect(lowest(theme, ['fg', 'fg-muted', `st-${state}-fg`], tint)).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    });

    it('keep an icon in the surface colour readable on a filled disc', () => {
      expect(lowest(theme, ['bg-surface'], ['st-fail', 'st-warn'])).toBeGreaterThanOrEqual(3);
    });

    it('keep the word on a filled tag readable, which only the red one can carry', () => {
      expect(lowest(theme, ['bg-surface'], ['st-fail'])).toBeGreaterThanOrEqual(4.5);
      // Amber is too light for that in the light theme, so its tag is dark amber on pale amber.
      expect(lowest('light', ['bg-surface'], ['st-warn'])).toBeLessThan(4.5);
    });

    it('keep a primary button and a toast readable: the page colour on the text colour', () => {
      expect(lowest(theme, ['bg', 'bg-surface'], ['fg'])).toBeGreaterThanOrEqual(7);
    });

    it('give the focus ring, strong borders and text on the accent at least 3:1', () => {
      expect(
        lowest(theme, ['accent', 'border-strong'], ['bg', 'bg-surface', 'bg-inset']),
      ).toBeGreaterThanOrEqual(3);
      expect(lowest(theme, ['on-accent'], ['accent'])).toBeGreaterThanOrEqual(4.5);
    });

    it('give the chart series, and the grey for everything else, at least 3:1 on the surfaces charts sit on', () => {
      expect(
        lowest(theme, ['series-1', 'series-other'], ['bg', 'bg-surface']),
      ).toBeGreaterThanOrEqual(3);
    });

    it('keep the state colours out of the charts', () => {
      const states = ['st-ok', 'st-warn', 'st-fail'].map((name) => tokens[theme][name]);
      for (const name of ['series-1', 'series-other', 'heat-1', 'heat-2', 'heat-3', 'heat-4']) {
        expect(tokens[theme][name]).toBeDefined();
        expect(states).not.toContain(tokens[theme][name]);
      }
    });

    it('make the lowest level of the heatmap visible on its surface', () => {
      expect(lowest(theme, ['heat-1'], ['bg', 'bg-surface'])).toBeGreaterThanOrEqual(2);
    });

    it('order the heatmap so that more is further from the empty cell', () => {
      const steps = [1, 2, 3, 4].map((level) => lowest(theme, [`heat-${level}`], ['bg-inset']));
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    });
  });
});
