import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/sofia-sans/400.css';
import '@fontsource/sofia-sans/600.css';
import '@fontsource/sofia-sans/700.css';
import '@fontsource/sofia-sans-extra-condensed/700.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import './styles.css';
import { AppTheme } from './components/AppTheme';
import { App } from './App';
import './i18n';
import { NotifierProvider } from './components/Notifier';
import { RoutePlannerProvider } from './hooks/routePlanner';
import { listenForInstall } from './services/install';
import { registerOffline } from './services/offline';
import { queryClient } from './services/queryClient';

listenForInstall();
registerOffline();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppTheme>
        <NotifierProvider>
          <RoutePlannerProvider>
            <App />
          </RoutePlannerProvider>
        </NotifierProvider>
      </AppTheme>
    </QueryClientProvider>
  </StrictMode>,
);
