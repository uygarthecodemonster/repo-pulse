import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { ActivityPage } from './activity/activity';
import { AgentsPage } from './agents/agents';
import { connectLive } from './lib/live';
import { createQueryClient } from './lib/queries';
import { OverviewPage } from './overview/overview';
import { RepoPage } from './repo/repo';
import { ReposPage } from './repos/repos';
import { ReviewPage } from './review/review';
import { SettingsPage } from './settings/settings';
import { StatsPage } from './stats/stats';
import { NotFound, Shell, type View } from './shell/shell';
import { TooltipProvider } from './ui/tooltip';

/** The views, in the order of the navigation. */
export const VIEWS: readonly View[] = [
  { to: '/', label: 'Overview', goKey: 'o' },
  { to: '/repos', label: 'Repositories', goKey: 'r' },
  { to: '/agents', label: 'Agents', goKey: 'c' },
  { to: '/activity', label: 'Activity', goKey: 'a' },
  { to: '/stats', label: 'Statistics', goKey: 's' },
  { to: '/review', label: 'Review', goKey: 'w' },
  { to: '/settings', label: 'Settings', goKey: ',' },
];

/** The views and the shell around them, for any router. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell views={VIEWS} />}>
        <Route index element={<OverviewPage />} />
        <Route path="repos" element={<ReposPage />} />
        <Route path="repos/*" element={<RepoPage />} />
        <Route path="agents" element={<AgentsPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

/** The whole page. */
export function App() {
  const [client] = useState(createQueryClient);
  useEffect(() => connectLive(client), [client]);
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
