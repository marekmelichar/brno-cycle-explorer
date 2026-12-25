import { useSyncExternalStore } from 'react';

/** Chrome's offer to put the app on the home screen; it comes once, soon after the start. */
interface InstallEvent extends Event {
  prompt: () => Promise<unknown>;
}
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const change = (e: InstallEvent | null) => {
  offer = e;
  listeners.forEach((l) => l());
};

export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // offered in the menu, not over the map
    change(e as InstallEvent);
  });
  window.addEventListener('appinstalled', () => change(null));
}

/** iPhones have no such event: the way leads through the share menu of Safari. */
const isIphone = () => /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;

/** How the app can be installed here; null = it cannot, or it already is. */
export function useInstall(): { by: 'prompt' | 'share'; install: () => void } | null {
  const e = useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, () => offer);
  if (e) {
    return {
      by: 'prompt',
      install: () => {
        void e.prompt();
        change(null); // it can be used only once
      },
    };
  }
  return isIphone() ? { by: 'share', install: () => undefined } : null;
}
