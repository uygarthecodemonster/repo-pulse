import { Route, Routes, useParams } from 'react-router';
import { repoRow } from '../repos/repos.test-support';
import { fakeServer, fireEvent, renderPage } from '../test/render';
import { Shell } from './shell';

/* The shell around three small pages, for the tests of what works on every view. */

export const VIEWS = [
  { to: '/', label: 'Overview', goKey: 'o' },
  { to: '/repos', label: 'Repositories', goKey: 'r' },
  { to: '/settings', label: 'Settings', goKey: ',' },
];
export const PULL = {
  id: 'PR_1',
  repo: 'tidewater/harbor-web',
  number: 412,
  title: 'Cache the tide tables',
  url: 'https://github.com/tidewater/harbor-web/pull/412',
  author: 'imani-o',
  isDraft: false,
  mine: false,
};
function Repo() {
  return <h1>The page of {useParams()['*']}</h1>;
}

export function shell(at = '/') {
  fakeServer({
    '/api/v1/status': {
      state: 'idle',
      lastSyncAt: null,
      retryAt: null,
      problem: null,
      budgets: [],
      tasks: [],
      conductor: null,
    },
    '/api/v1/repos': { repos: [repoRow('tidewater/harbor-web'), repoRow('rowan-vale/atlas-cli')] },
    '/api/v1/pulls': { pulls: [PULL] },
  });
  return renderPage(
    <Routes>
      <Route element={<Shell views={VIEWS} />}>
        <Route index element={<h1>The overview</h1>} />
        <Route
          path="repos"
          element={
            <>
              <h1>The repositories</h1>
              <input aria-label="A field of the page" />
            </>
          }
        />
        <Route path="repos/*" element={<Repo />} />
        <Route path="settings" element={<h1>The settings</h1>} />
      </Route>
    </Routes>,
    { at },
  );
}

/** A key pressed on the page at a given time, in milliseconds. */
export function press(key: string, at: number, target: Element = document.body) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'timeStamp', { value: at });
  fireEvent(target, event);
  return event;
}
