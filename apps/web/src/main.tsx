import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

listenForInstall();
registerOffline();
const queryClient = new QueryClient({ defaultOptions: {
  // 'always': without a signal the stored data must be asked for, and the rest must fail aloud instead of waiting
  queries: { refetchOnWindowFocus: false, networkMode: 'always' },
  mutations: { networkMode: 'always' },
} });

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
