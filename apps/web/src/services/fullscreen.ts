import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';

/** iPhones do not offer it to web pages; there the icon on the home screen is the most. */
export const canFullscreen = () => typeof document !== 'undefined' && !!document.fullscreenEnabled;

const enter = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);

export function setFullscreen(on: boolean) {
  useAppStore.getState().set({ fullscreen: on });
  if (on) void enter();
  else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** A moment to tell a switch to another app from leaving the full screen on purpose. */
const SETTLE_MS = 600;

/** The browser enters the full screen only after a touch: with the setting on, the first one does it. */
export function useFullscreen() {
  const on = useAppStore((s) => s.fullscreen);
  useEffect(() => {
    if (!on || !canFullscreen()) return;
    let timer = 0;
    const touch = (e: Event) => {
      // the switch itself decides on its own
      if (!document.fullscreenElement && !(e.target as Element | null)?.closest?.('[data-fullscreen-switch]')) void enter();
    };
    const change = () => {
      clearTimeout(timer);
      if (document.fullscreenElement) return;
      timer = window.setTimeout(() => {
        // left with the back gesture or Esc: do not force it back
        if (!document.fullscreenElement && document.visibilityState === 'visible') useAppStore.getState().set({ fullscreen: false });
      }, SETTLE_MS);
    };
    document.addEventListener('click', touch, true);
    document.addEventListener('fullscreenchange', change);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', touch, true);
      document.removeEventListener('fullscreenchange', change);
    };
  }, [on]);
}
