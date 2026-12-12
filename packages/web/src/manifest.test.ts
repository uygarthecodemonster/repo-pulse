import { describe, expect, it } from 'vitest';
import page from '../index.html?raw';
import manifestText from '../public/manifest.webmanifest?raw';

interface Manifest {
  name: string;
  start_url: string;
  scope: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
  shortcuts: { name: string; url: string }[];
}

const manifest = JSON.parse(manifestText) as Manifest;
/** The files that are served as they are, by the name they are asked for. */
const served = Object.keys(import.meta.glob('../public/*')).map((file) =>
  file.replace('../public', ''),
);

/*
 * What a browser needs before it offers to install the page as an app:
 * a name, a start address, a window of its own, and icons that exist.
 */
describe('the web app manifest', () => {
  it('describes an app in a window of its own that starts at the overview', () => {
    expect(manifest).toMatchObject({
      name: 'repo-pulse',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    });
  });

  it('opens in the colour of the page, so there is no flash', () => {
    expect(manifest.background_color).toBe('#fafaf8');
    expect(page).toContain(
      '<meta name="theme-color" content="#fafaf8" media="(prefers-color-scheme: light)" />',
    );
    expect(page).toContain(
      '<meta name="theme-color" content="#161614" media="(prefers-color-scheme: dark)" />',
    );
  });

  it('names icons that are served, in the sizes an installed app needs', () => {
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      'any any',
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ]);
    for (const icon of manifest.icons) expect(served).toContain(icon.src);
  });

  it('offers the views as shortcuts on the app icon', () => {
    expect(manifest.shortcuts).toEqual([
      { name: 'Repositories', url: '/repos' },
      { name: 'Activity', url: '/activity' },
      { name: 'Statistics', url: '/stats' },
    ]);
  });

  it('is linked from the page, with the icon', () => {
    expect(page).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(page).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml" />');
    expect(served).toEqual(
      expect.arrayContaining(['/manifest.webmanifest', '/icon.svg', '/icon-192.png']),
    );
  });
});
