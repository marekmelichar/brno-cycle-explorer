import { useEffect } from 'react';
import { useNotify } from '../components/Notifier';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';

/** The stored copy of the app; only in the built app, development must always see the current code. */
export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // after the map: storing the files must not slow down the first start
  window.addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('/sw.js').catch(() => undefined), 3000));
}

/** Says once that the signal is gone and what still works; not during a ride, where it comes and goes. */
export function useOfflineNotice() {
  const { t } = useI18n();
  const notify = useNotify();
  useEffect(() => {
    const tell = () => !navigator.onLine && !useAppStore.getState().ride && notify(t('app.offline'), 'warning');
    tell();
    window.addEventListener('offline', tell);
    return () => window.removeEventListener('offline', tell);
  }, [notify, t]);
}
