import { create } from 'zustand';
import { useAppStore } from '../store/useAppStore';
import { lossOf, updateStep, type Loss } from './updateRules';

/**
 * New versions of an app that stays open for days (on the home screen it is only put to the background):
 * looks for one on every return, downloads it in the background and switches to it (updateRules.ts).
 */
interface UpdateState {
  /** The built app with a service worker; development has none. */
  watching: boolean;
  /** A newer version is downloaded; `tell` = it is time to say so. */
  ready: boolean;
  tell: boolean;
}
export const useUpdate = create<UpdateState>(() => ({ watching: false, ready: false, tell: false }));

const CHECK_EVERY_MS = 3600_000;
/** Going back and forth between apps must not ask the server every time. */
const CHECK_GAP_MS = 60_000;
const ANSWER_MS = 2000;
const RELOAD_GAP_MS = 10 * 60_000;
const RELOADED = 'bce-updated-at';

let registration: ServiceWorkerRegistration | null = null;
let checkedAt = 0;
let touched = true;
let switching = false;

/** File this page was started from; its name changes with every version. */
const entry = () => {
  const src = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  return src ? new URL(src).pathname : null;
};
/** Version for the settings: the hash in the name of that file. */
export const appVersion = () => /index-([\w-]+)\.js$/.exec(entry() ?? '')?.[1] ?? null;

/** Is the running page from the same build as the worker? null = the worker does not know (an older one). */
function sameBuild(worker: ServiceWorker): Promise<boolean | null> {
  const has = entry();
  if (!has) return Promise.resolve(null);
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => resolve(null), ANSWER_MS);
    port1.onmessage = (e) => {
      clearTimeout(timer);
      port1.close();
      resolve(e.data === true);
    };
    worker.postMessage({ has }, [port2]);
  });
}

function typing(): boolean {
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')]
    .some((f) => ['text', 'search', 'textarea'].includes(f.type) && f.getAttribute('aria-hidden') !== 'true' && !!f.value.trim());
}
/** Something is being read or set: nothing is lost, but it must not vanish by itself. */
const dialogOpen = () => !!document.querySelector('[role="dialog"]');
export const currentLoss = (): Loss => lossOf(useAppStore.getState(), typing());

function reloadedLately(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < RELOAD_GAP_MS;
  } catch {
    return true; // cannot be remembered: rather ask than reload again and again
  }
}

/** Reads the state of the workers and does what is right for the user now. */
async function evaluate() {
  const waiting = registration?.waiting;
  if (waiting && !switching) {
    const same = await sameBuild(waiting);
    // the page came from the network and is already the new version: only its worker is late
    if (same) waiting.postMessage({ takeOver: true });
    else if (same === false) useUpdate.setState({ ready: true });
  }
  if (switching || !useUpdate.getState().ready || document.visibilityState !== 'visible') return;
  const step = updateStep({ riding: !!useAppStore.getState().ride, loss: currentLoss(), touched: touched || dialogOpen(), reloadedLately: reloadedLately() });
  if (step === 'reload') {
    try {
      sessionStorage.setItem(RELOADED, String(Date.now()));
    } catch {
      return;
    }
    applyUpdate();
  } else useUpdate.setState({ tell: step === 'tell' });
}

/** Switches to the downloaded version. `url`: where to continue (a link with the plan). */
export function applyUpdate(url?: string) {
  if (switching) return;
  switching = true;
  let gone = false;
  const go = () => {
    if (gone) return;
    gone = true;
    if (url) location.replace(url);
    else location.reload();
  };
  const waiting = registration?.waiting;
  if (!waiting) return go(); // another window has switched already
  navigator.serviceWorker.addEventListener('controllerchange', go, { once: true });
  setTimeout(go, 3000);
  waiting.postMessage({ takeOver: true });
}

const installed = (w: ServiceWorker) =>
  new Promise<void>((resolve) => {
    const look = () => w.state !== 'installing' && resolve();
    w.addEventListener('statechange', look);
    look();
  });

export type CheckResult = 'current' | 'ready' | 'failed';
/** Asks the server for a new version and waits until it is downloaded. */
export async function checkForUpdate(): Promise<CheckResult> {
  if (!registration) return 'failed';
  checkedAt = Date.now();
  try {
    await registration.update();
  } catch {
    return 'failed'; // no signal
  }
  const incoming = registration.installing;
  if (incoming) {
    await installed(incoming);
    if (incoming.state === 'redundant') return 'failed';
  }
  await evaluate();
  return useUpdate.getState().ready ? 'ready' : 'current';
}

export function watchUpdates(r: ServiceWorkerRegistration) {
  registration = r;
  checkedAt = Date.now(); // registering has just asked
  useUpdate.setState({ watching: true });

  // the very first worker takes over a page of its own version
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const first = !controlled;
    controlled = true;
    const worker = navigator.serviceWorker.controller;
    if (first || switching || !worker) return;
    // another window has switched to a new version
    if ((await sameBuild(worker)) === false) {
      useUpdate.setState({ ready: true });
      void evaluate();
    }
  });
  const follow = (w: ServiceWorker | null) => w && void installed(w).then(evaluate);
  r.addEventListener('updatefound', () => follow(r.installing));
  follow(r.installing);

  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, () => { touched = true; }, { capture: true, passive: true });
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    touched = false;
    void evaluate();
    if (Date.now() - checkedAt > CHECK_GAP_MS) void checkForUpdate();
  };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', (e) => e.persisted && back());
  window.addEventListener('online', () => void checkForUpdate());
  setInterval(() => void checkForUpdate(), CHECK_EVERY_MS);
  // a ride hides the message; it comes when the ride ends
  useAppStore.subscribe((s, before) => {
    if (!!s.ride !== !!before.ride) void evaluate();
  });
  void evaluate();
}
