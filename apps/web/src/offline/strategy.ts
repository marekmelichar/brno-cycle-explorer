/** What the service worker does with a request. No imports: this file ends up in sw.js. */
export type Strategy = 'page' | 'asset' | 'tile' | 'data' | null;

const TILES = 'https://tiles.openfreemap.org';
const HEIGHTS = 'https://s3.amazonaws.com/elevation-tiles-prod/';
/** Useful without a signal and the same for everybody; positions, routes and searches are never stored. */
const DATA = ['/api/config', '/api/infrastructure', '/api/stairs'];

export function strategyFor(r: { url: string; method: string; mode: string }, origin: string): Strategy {
  if (r.method !== 'GET') return null;
  const url = new URL(r.url);
  if (url.origin === origin) {
    if (r.mode === 'navigate') return url.pathname.startsWith('/api/') ? null : 'page';
    if (url.pathname.startsWith('/api/')) return DATA.includes(url.pathname) ? 'data' : null;
    return url.pathname === '/sw.js' ? null : 'asset';
  }
  // the style and the list of tiles name the current version of the map: ask first
  if (url.origin === TILES) return /\.(pbf|png|jpe?g|webp)$/.test(url.pathname) ? 'tile' : 'data';
  return r.url.startsWith(HEIGHTS) ? 'tile' : null;
}

/** Tiles of the map are published anew every week under a new version; without a signal an older one is better than none. */
export function tileKey(url: string): { key: string; version: string } {
  const m = /^(https:\/\/tiles\.openfreemap\.org\/planet\/)([^/]+)(\/\d+\/\d+\/\d+\.pbf)$/.exec(url);
  return m ? { key: `${m[1]}any${m[3]}`, version: m[2] } : { key: url, version: '' };
}
