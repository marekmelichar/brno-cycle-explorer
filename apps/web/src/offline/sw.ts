import { strategyFor, tileKey } from './strategy';

/**
 * Service worker: the app starts and shows the places seen before also without a signal.
 * The page itself always comes from the network when there is one, so a reload is always the
 * current version; the stored copy is only for the way without a signal.
 * A new worker waits until the page tells it to take over (services/update.ts).
 */

// the DOM and worker libraries cannot be loaded together; only what is used here
interface LifeEvent extends Event { waitUntil(p: Promise<unknown>): void }
interface LoadEvent extends LifeEvent { request: Request; respondWith(r: Promise<Response>): void }
const sw = self as unknown as {
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', f: (e: LifeEvent) => void): void;
  addEventListener(type: 'message', f: (e: LifeEvent & { data: unknown; ports: readonly MessagePort[] }) => void): void;
  addEventListener(type: 'fetch', f: (e: LoadEvent) => void): void;
};

/** Filled in by the build (vite.config.ts): the files of the app and a hash of them. */
const BUILD = JSON.parse('__BUILD__') as { version: string; files: string[] };
const SHELL = `bce-shell-${BUILD.version}`;
const DATA = 'bce-data-1';
const TILES = 'bce-tiles-1';
const KEEP = [SHELL, DATA, TILES];
/** About 100 MB of map; the oldest go first. */
const MAX_TILES = 3000;
const PATIENCE_MS = 4000;
const VERSION = 'x-bce-version';

sw.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(BUILD.files.map((f) => new Request(f, { cache: f.startsWith('/assets/') ? 'default' : 'reload' })))));
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const names = await caches.keys();
      // another window may still run the previous version and need its files
      const previous = names.filter((n) => n.startsWith('bce-shell-') && n !== SHELL).pop();
      for (const name of names) if (name.startsWith('bce-') && !KEEP.includes(name) && name !== previous) await caches.delete(name);
      await sw.clients.claim();
    })(),
  );
});

/** The network, or the stored copy when it fails or a weak signal takes too long. */
async function networkFirst(request: Request, stored: () => Promise<Response | undefined>, store?: (r: Response) => Promise<void>): Promise<Response> {
  const net = fetch(request).then(async (r) => {
    if (r.ok) await store?.(r.clone()).catch(() => undefined); // full storage must not break the page
    return r;
  });
  const late = new Promise<null>((ok) => setTimeout(() => ok(null), PATIENCE_MS));
  const first = await Promise.race([net.catch(() => null), late]);
  if (first && first.status < 500) return first;
  return (await stored()) ?? net;
}

let puts = 0;
async function storeTile(key: string, version: string, r: Response) {
  const cache = await caches.open(TILES);
  const headers = new Headers({ 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', [VERSION]: version });
  await cache.put(key, new Response(await r.blob(), { headers }));
  if (++puts % 100) return;
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k);
}

async function tile(request: Request, done: (p: Promise<unknown>) => void): Promise<Response> {
  const { key, version } = tileKey(request.url);
  const hit = await caches.open(TILES).then((c) => c.match(key)).catch(() => undefined);
  if (hit && hit.headers.get(VERSION) === version) return hit;
  try {
    const r = await fetch(request);
    if (r.status === 200) done(storeTile(key, version, r.clone()).catch(() => undefined));
    return r.status >= 500 && hit ? hit : r;
  } catch (e) {
    if (hit) return hit;
    throw e;
  }
}

function answer(request: Request, done: (p: Promise<unknown>) => void): Promise<Response> | null {
  switch (strategyFor(request, sw.location.origin)) {
    case 'page':
      return networkFirst(request, () => caches.match('/', { cacheName: SHELL }));
    case 'asset':
      return caches.match(request, { cacheName: SHELL, ignoreSearch: true })
        .then((r) => r ?? (new URL(request.url).pathname.startsWith('/assets/') ? caches.match(request, { ignoreSearch: true }) : undefined))
        .then((r) => r ?? fetch(request));
    case 'data':
      return networkFirst(request, () => caches.match(request.url, { cacheName: DATA }), async (r) => (await caches.open(DATA)).put(request.url, r));
    case 'tile':
      return tile(request, done);
    default:
      return null;
  }
}

sw.addEventListener('fetch', (e) => {
  const response = answer(e.request, (p) => e.waitUntil(p));
  if (response) e.respondWith(response);
});

/**
 * loaded: addresses the page loaded before this worker started (services/offline.ts): what belongs to the map and the data is stored now.
 * has: is this file a part of your build? takeOver: do not wait for the other windows to close.
 */
sw.addEventListener('message', (e) => {
  const { loaded, has, takeOver } = (e.data ?? {}) as { loaded?: string[]; has?: string; takeOver?: boolean };
  if (has) e.ports[0]?.postMessage(BUILD.files.includes(has));
  if (takeOver) e.waitUntil(sw.skipWaiting());
  for (const url of loaded ?? []) {
    const request = new Request(url);
    if (!['data', 'tile'].includes(strategyFor(request, sw.location.origin) ?? '')) continue;
    e.waitUntil(answer(request, (p) => e.waitUntil(p))!.catch(() => undefined));
  }
});
