/*
 * Applies the theme and calm choices from an earlier visit before the page
 * is drawn, so it never flashes in the wrong theme. It is a file of its own
 * because the page's security policy allows no inline script. It does the
 * same as `restoreChoices` in src/lib/theme.ts.
 */
/* global document, localStorage */
(function () {
  try {
    var theme = localStorage.getItem('repo-pulse.theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    if (localStorage.getItem('repo-pulse.calm') === 'true')
      document.documentElement.dataset.calm = 'true';
  } catch {
    // Storage is turned off: the page follows the system.
  }
})();
