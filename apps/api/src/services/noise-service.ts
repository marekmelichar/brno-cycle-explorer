import { gzipSync } from 'node:zlib';
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';
import type { LngLat, NoiseMeta, NoiseProfile } from '@bce/shared';
import { NOISE_BANDS, classRuns, esriRingsToMultiPolygon, noiseBand, summarizeNoise } from '@bce/geo';
import { FileCache } from '../cache/file-cache';
import type { Logger } from './infrastructure-service';

interface EsriFeature {
  attributes: { db_low?: number; lden?: string };
  geometry?: { rings?: number[][][] };
}

interface CachedNoise {
  meta: { sourceUrl: string; lastRefreshed: string; features: number };
  data: GeoJSON.FeatureCollection;
}

type TileIndex = ReturnType<typeof geojsonvt>;
type VtFeature = { type: number; geometry: number[][][]; tags: Record<string, unknown> };

/**
 * A z14 tile prepared for point lookups: per band, polygon edges bucketed by row, so a point is
 * tested only against the edges that cross its row (a band can have thousands of edges per tile).
 */
interface PreparedTile {
  bands: Array<{ db: number; rows: Float64Array[] }>;
}

/** Profile lookups and served tiles are cut at this zoom; MapLibre over-zooms beyond it. */
export const NOISE_MAX_ZOOM = 14;
const EXTENT = 4096;
const TILE_CACHE = 600;
/** Above the ~250 z14 tiles of Brno, so the warm-up is never evicted. */
const PREPARED_CACHE = 400;
/** Rows per prepared tile (64 units of a 4096 extent each). */
const ROWS = 64;
const ROW_H = 4096 / ROWS;

/** Buckets every edge of the band's rings by the rows its y-range covers. Edges as x1,y1,x2,y2. */
export function prepareBand(rings: number[][][]): Float64Array[] {
  const tmp: number[][] = Array.from({ length: ROWS }, () => []);
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi === yj) continue; // horizontal edges never cross a horizontal ray
      const r0 = Math.max(0, Math.floor(Math.min(yi, yj) / ROW_H));
      const r1 = Math.min(ROWS - 1, Math.floor(Math.max(yi, yj) / ROW_H));
      for (let r = r0; r <= r1; r++) tmp[r].push(xi, yi, xj, yj);
    }
  return tmp.map((a) => Float64Array.from(a));
}

/** Even-odd test against the edges of one row bucket (holes toggle back out). */
export function insideRow(edges: Float64Array, px: number, py: number): boolean {
  let inside = false;
  for (let k = 0; k < edges.length; k += 4) {
    const xi = edges[k], yi = edges[k + 1], xj = edges[k + 2], yj = edges[k + 3];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Brno strategic noise map (Lden 2022): one multipolygon per 5 dB band, downloaded from the city GIS
 * (ArcGIS FeatureServer, Esri JSON) and kept as GeoJSON in the file cache. Serves it as vector tiles
 * (the browser loads only what it shows, instead of ~13 MB) and classifies routes by noise level.
 * The data is a five-yearly survey, so it is refreshed rarely; a failed download keeps good data.
 */
export class NoiseService {
  private current: CachedNoise | null = null;
  private index: TileIndex | null = null;
  private refreshPromise: Promise<void> | null = null;
  private lastError: { message: string; at: string } | null = null;
  private readonly tiles = new Map<string, Buffer | null>();
  private readonly prepared = new Map<string, PreparedTile | null>();
  /** Bumped on every new data set: an older warm-up loop stops. */
  private generation = 0;

  constructor(
    private readonly layerUrl: string,
    private readonly cache: FileCache<CachedNoise>,
    private readonly log: Logger,
    private readonly timeoutMs = 120_000,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get available() {
    return !!this.layerUrl;
  }

  get ready() {
    return !!this.index;
  }

  async init(refreshIfOlderThanDays: number): Promise<void> {
    if (!this.available) return;
    const cached = await this.cache.read();
    if (cached?.data) this.use(cached);
    const last = this.current?.meta.lastRefreshed;
    if (!last || (Date.now() - Date.parse(last)) / 8.64e7 > refreshIfOlderThanDays) this.refresh().catch(() => undefined);
  }

  getMeta(): NoiseMeta {
    return {
      available: this.available,
      ready: this.ready,
      lastRefreshed: this.current?.meta.lastRefreshed ?? null,
      refreshing: !!this.refreshPromise,
      lastError: this.lastError,
    };
  }

  private use(c: CachedNoise) {
    // tolerance 8/4096 = 1 px of a 512 px tile (~3 m at z14): invisible, and tiles ~3× smaller
    this.index = geojsonvt(c.data as never, { maxZoom: NOISE_MAX_ZOOM, indexMaxZoom: 6, tolerance: 8, buffer: 32, extent: EXTENT });
    const bbox = dataBbox(c.data);
    // the tile index holds everything needed from now on: keep only the metadata (~60 MB less heap)
    this.current = { meta: c.meta, data: { type: 'FeatureCollection', features: [] } };
    this.tiles.clear();
    this.prepared.clear();
    if (bbox) void this.warmUp(bbox, ++this.generation);
  }

  /**
   * Prepares every z14 tile of the data area in the background (~250 tiles, about a second of CPU
   * in total), a few at a time, so the first route in an area does not wait for tile cutting.
   * Memory ends up the same as after routes have covered the city (the tile index caches tiles).
   */
  private async warmUp([w, s, e, n]: [number, number, number, number], gen: number) {
    const [x0, y0] = tileXY(w, n);
    const [x1, y1] = tileXY(e, s);
    const started = Date.now();
    let count = 0;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        if (gen !== this.generation) return;
        this.preparedTile(x, y);
        if (++count % 4 === 0) await new Promise((r) => setImmediate(r)); // let requests through
      }
    this.log.info({ tiles: count, ms: Date.now() - started }, 'Noise lookup tiles prepared');
  }

  private preparedTile(x: number, y: number): PreparedTile | null {
    const key = `${x}/${y}`;
    if (this.prepared.has(key)) {
      const hit = this.prepared.get(key)!;
      this.prepared.delete(key); // LRU: move to the end
      this.prepared.set(key, hit);
      return hit;
    }
    const t = this.index!.getTile(NOISE_MAX_ZOOM, x, y);
    const bands = ((t?.features ?? []) as unknown as VtFeature[])
      .filter((f) => f.type === 3)
      .map((f) => ({ db: Number(f.tags.db), rows: prepareBand(f.geometry) }))
      .sort((a, b) => b.db - a.db); // loudest first: the first hit is the answer
    const p = bands.length ? { bands } : null;
    this.prepared.set(key, p);
    while (this.prepared.size > PREPARED_CACHE) this.prepared.delete(this.prepared.keys().next().value!);
    return p;
  }

  refresh(): Promise<void> {
    if (this.refreshPromise) return this.refreshPromise;
    const started = Date.now();
    this.refreshPromise = (async () => {
      try {
        const q = new URLSearchParams({
          where: '1=1',
          outFields: 'db_low,lden',
          outSR: '4326',
          geometryPrecision: '6',
          maxAllowableOffset: '0.00003', // ~2–3 m: invisible at street zoom, ~10 % smaller
          f: 'json',
        });
        const res = await this.fetchFn(`${this.layerUrl.replace(/\/$/, '')}/query?${q}`, { signal: AbortSignal.timeout(this.timeoutMs) });
        if (!res.ok) throw new Error(`Hluková mapa: HTTP ${res.status}`);
        const json = (await res.json()) as { features?: EsriFeature[]; error?: { message?: string }; exceededTransferLimit?: boolean };
        if (json.error) throw new Error(`Hluková mapa: ${json.error.message ?? 'chyba služby'}`);
        if (json.exceededTransferLimit) throw new Error('Hluková mapa: služba vrátila jen část dat.');
        const features: GeoJSON.Feature[] = [];
        for (const f of json.features ?? []) {
          const db = Number(f.attributes.db_low ?? Number(f.attributes.lden) - 5);
          if (!Number.isFinite(db) || !f.geometry?.rings?.length) continue;
          features.push({ type: 'Feature', properties: { db, band: noiseBand(db).id }, geometry: { type: 'MultiPolygon', coordinates: esriRingsToMultiPolygon(f.geometry.rings) } });
        }
        if (!features.length) throw new Error('Hluková mapa: služba nevrátila žádná pásma.');
        const data: CachedNoise = { meta: { sourceUrl: this.layerUrl, lastRefreshed: new Date().toISOString(), features: features.length }, data: { type: 'FeatureCollection', features } };
        this.use(data);
        this.lastError = null;
        await this.cache.write(data).catch((e) => this.log.warn({ err: String(e) }, 'Could not write noise cache'));
        this.log.info({ bands: features.length, ms: Date.now() - started }, 'Noise map refreshed');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.lastError = { message, at: new Date().toISOString() };
        this.log.error({ err: message }, 'Noise map refresh failed');
        throw err;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }

  /** Gzipped Mapbox Vector Tile (layer "noise"), or null for an empty tile. */
  tile(z: number, x: number, y: number): Buffer | null {
    if (!this.index || z > NOISE_MAX_ZOOM) return null;
    const key = `${z}/${x}/${y}`;
    if (this.tiles.has(key)) return this.tiles.get(key)!;
    const t = this.index.getTile(z, x, y);
    const buf = t && t.features.length ? gzipSync(Buffer.from(vtpbf.fromGeojsonVt({ noise: t } as never, { version: 2, extent: EXTENT }))) : null;
    this.tiles.set(key, buf);
    while (this.tiles.size > TILE_CACHE) this.tiles.delete(this.tiles.keys().next().value!);
    return buf;
  }

  /** Noise level (dB Lden, lower bound of the band) at a point; null = below 50 dB or no data. */
  levelAt([lon, lat]: LngLat): number | null {
    if (!this.index) return null;
    const n = 2 ** NOISE_MAX_ZOOM;
    const wx = ((lon + 180) / 360) * n;
    const r = (lat * Math.PI) / 180;
    const wy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    const t = this.preparedTile(tx, ty);
    if (!t) return null;
    const px = (wx - tx) * EXTENT;
    const py = (wy - ty) * EXTENT;
    const row = Math.min(ROWS - 1, Math.max(0, Math.floor(py / ROW_H)));
    for (const b of t.bands) if (insideRow(b.rows[row], px, py)) return b.db;
    return null;
  }

  profile(lines: LngLat[][]): NoiseProfile | null {
    if (!this.index) return null;
    const runs = classRuns(lines, (p) => noiseBand(this.levelAt(p)).id);
    return {
      ...summarizeNoise(runs),
      runs: runs.map((r) => ({ coordinates: r.coordinates, band: r.classId, length: Math.round(r.length) })),
    };
  }
}

function tileXY(lon: number, lat: number): [number, number] {
  const n = 2 ** NOISE_MAX_ZOOM;
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
}

/** Bounding box of the outer rings of all (multi)polygons, or null for no data. */
function dataBbox(fc: GeoJSON.FeatureCollection): [number, number, number, number] | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const f of fc.features) {
    const g = f.geometry;
    const polys = g.type === 'MultiPolygon' ? g.coordinates : g.type === 'Polygon' ? [g.coordinates] : [];
    for (const p of polys)
      for (const [x, y] of p[0] ?? []) {
        if (x < w) w = x;
        if (x > e) e = x;
        if (y < s) s = y;
        if (y > n) n = y;
      }
  }
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

export { NOISE_BANDS };
export const NOISE_ATTRIBUTION = 'Hluk: © <a href="https://data.brno.cz" target="_blank" rel="noreferrer">město Brno</a> (CC BY)';
