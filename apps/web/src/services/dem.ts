import type { LngLat, TerrainConfig } from '@bce/shared';

/**
 * Elevation lookup from the same raster-dem tiles the map uses for relief (browser-cached, no extra
 * service). Zoom 13 ≈ 15 m per pixel in Brno: plenty for gradients measured over ~80 m.
 */
const SAMPLE_ZOOM = 13;
const TILE = 256;
const MAX_TILES = 400;
/** Decoded tiles kept in memory (256 KB each). */
const MAX_CACHE = 160;

type Grid = Float32Array | null;
const cache = new Map<string, Promise<Grid>>();

function decode(t: TerrainConfig, px: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(TILE * TILE);
  for (let i = 0; i < out.length; i++) {
    const r = px[i * 4];
    const g = px[i * 4 + 1];
    const b = px[i * 4 + 2];
    out[i] = t.encoding === 'mapbox' ? -10000 + (r * 65536 + g * 256 + b) * 0.1 : r * 256 + g + b / 256 - 32768;
  }
  return out;
}

async function loadTile(t: TerrainConfig, z: number, x: number, y: number): Promise<Grid> {
  try {
    const url = t.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    const res = await fetch(url);
    if (!res.ok) return null;
    // no colour management / premultiplication: the RGB values ARE the heights
    const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TILE, TILE) : Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, TILE, TILE);
    bmp.close();
    return decode(t, ctx.getImageData(0, 0, TILE, TILE).data);
  } catch {
    return null;
  }
}

function worldPx(p: LngLat, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const lat = (Math.max(-85, Math.min(85, p[1])) * Math.PI) / 180;
  return [((p[0] + 180) / 360) * n, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n];
}

export interface ElevationSampler {
  elevationAt: (p: LngLat) => number | null;
  /** Share of the requested tiles that loaded (1 = all). */
  coverage: number;
}

/** Loads the tiles that cover the given lines and returns a synchronous, bilinear sampler. */
export async function createElevationSampler(t: TerrainConfig, lines: LngLat[][]): Promise<ElevationSampler> {
  const z = Math.min(SAMPLE_ZOOM, t.maxzoom);
  const keys = new Set<string>();
  for (const line of lines)
    for (const p of line) {
      const [x, y] = worldPx(p, z);
      // the 2×2 neighbourhood of a sample can cross into the next tile
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) keys.add(`${Math.floor((x + dx) / TILE)}/${Math.floor((y + dy) / TILE)}`);
    }
  if (keys.size > MAX_TILES) throw new Error('route too large for elevation sampling');
  const grids = new Map<string, Grid>();
  await Promise.all(
    [...keys].map(async (k) => {
      const ck = `${t.url}|${z}/${k}`;
      if (!cache.has(ck)) {
        const [x, y] = k.split('/').map(Number);
        cache.set(ck, loadTile(t, z, x, y));
        // oldest first (Map keeps insertion order); tiles still needed are simply loaded again
        while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
      }
      grids.set(k, await cache.get(ck)!);
    }),
  );
  const loaded = [...grids.values()].filter(Boolean).length;

  const at = (gx: number, gy: number): number | null => {
    const g = grids.get(`${Math.floor(gx / TILE)}/${Math.floor(gy / TILE)}`);
    if (!g) return null;
    const v = g[(gy % TILE) * TILE + (gx % TILE)];
    return Number.isFinite(v) && v > -500 && v < 9000 ? v : null;
  };
  const elevationAt = (p: LngLat): number | null => {
    const [x, y] = worldPx(p, z);
    // pixel centres are at +0.5
    const fx = x - 0.5;
    const fy = y - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    if (a === null || b === null || c === null || d === null) return a ?? b ?? c ?? d;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  return { elevationAt, coverage: keys.size ? loaded / keys.size : 0 };
}
