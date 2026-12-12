import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { connectLive } from './lib/live';
import { createQueryClient } from './lib/queries';
import { OverviewPage } from './overview/overview';
import { NotFound, Shell, type View } from './shell/shell';
import { TooltipProvider } from './ui/tooltip';

/** The views, in the order of the navigation. */
export const VIEWS: readonly View[] = [{ to: '/', label: 'Overview' }];

/** The views and the shell around them, for any router. */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell views={VIEWS} />}>
        <Route index element={<OverviewPage />} />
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
