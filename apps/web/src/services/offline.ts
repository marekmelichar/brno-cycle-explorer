import { useEffect } from 'react';
import { useNotify } from '../components/Notifier';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { getMapHandle } from './mapHandle';
import { watchUpdates } from './update';

/**
 * On the first visit the map is on the screen before the service worker starts, so nothing of it
 * would be stored: ask once more (mostly answered by the browser's own cache).
 */
function storeFirstVisit() {
  // the worker picks from them what it stores
  navigator.serviceWorker.controller?.postMessage({ loaded: [...new Set(performance.getEntriesByType('resource').map((r) => r.name))] });
  const map = getMapHandle();
  for (const [id, s] of Object.entries(map?.getStyle()?.sources ?? {})) {
    // the tiles are loaded by the workers of the map, the page does not know their addresses
    if (s.type === 'vector' || s.type === 'raster' || s.type === 'raster-dem') map!.refreshTiles(id);
  }
}

/** The stored copy of the app; only in the built app, development must always see the current code. */
export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', storeFirstVisit, { once: true });
  // after the map: storing the files must not slow down the first start
  window.addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('/sw.js').then(watchUpdates).catch(() => undefined), 3000));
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
