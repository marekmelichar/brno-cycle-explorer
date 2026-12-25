import { VectorTile, type VectorTileLayer } from '@mapbox/vector-tile';
import { classifySurface, type RidePoint, type StopGroup, type StopPlace, type SurfaceClass } from '@bce/geo';
import type { LngLat, OsmInterval } from '@bce/shared';
import Pbf from 'pbf';
import { PMTiles } from 'pmtiles';

/**
 * What the cycling overlay tiles say along a route: stops, numbers of marked routes and the surface.
 * Read straight from the archive, so it works with all cycling layers switched off.
 */
export type TripPlaceType = 'water' | 'restaurant' | 'cafe' | 'pub' | 'bike_shop' | 'repair';
export type TripPlace = StopPlace<TripPlaceType>;

const GROUP: Record<TripPlaceType, StopGroup> = { water: 'water', restaurant: 'food', cafe: 'food', pub: 'food', bike_shop: 'service', repair: 'service' };

export interface SurfaceRun {
  from: number;
  to: number;
  cls: SurfaceClass;
  /** OSM value of `surface`, when there is one. */
  surface: string | null;
}

export interface TripTiles {
  places: TripPlace[];
  /** Numbers of marked routes the ride follows for a good part, the longest first. */
  refs: string[];
  surface: SurfaceRun[];
}

/** Farther than this from the line, a way in OSM is another way (m). */
const ON_WAY_M = 12;
const ON_ROUTE_M = 25;
/** A marked route counts from this share of the ride. */
const REF_SHARE = 0.15;
const MAX_TILES = 250;

/** Position in tile units: x/y of the tile plus the fraction inside it. */
export function tilePos([lng, lat]: LngLat, z: number): [number, number] {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

type Props = Record<string, string | number | boolean>;
/** Properties of the line nearest to each point (tile units), or null when none is within `within`. */
export function nearestLines(layer: VectorTileLayer | undefined, pts: Array<[number, number]>, within: number, accept?: (p: Props) => boolean): Array<Props | null> {
  const best = pts.map(() => ({ off: within, props: null as Props | null }));
  for (let f = 0; f < (layer?.length ?? 0); f++) {
    const feature = layer!.feature(f);
    if (feature.type !== 2 || (accept && !accept(feature.properties))) continue;
    for (const line of feature.loadGeometry())
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        pts.forEach(([x, y], k) => {
          if (x < Math.min(a.x, b.x) - within || x > Math.max(a.x, b.x) + within || y < Math.min(a.y, b.y) - within || y > Math.max(a.y, b.y) + within) return;
          const t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
          const off = Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
          if (off <= best[k].off) best[k] = { off, props: feature.properties };
        });
      }
  }
  return best.map((b) => b.props);
}

/** Runs of one surface from one value per point (each point stands for the stretch around it). */
export function runsFromPoints(points: RidePoint[], values: Array<{ cls: SurfaceClass; surface: string | null }>): SurfaceRun[] {
  const out: SurfaceRun[] = [];
  points.forEach((p, i) => {
    const from = i ? (points[i - 1].d + p.d) / 2 : 0;
    const to = i < points.length - 1 ? (p.d + points[i + 1].d) / 2 : p.d;
    const last = out[out.length - 1];
    if (last && last.cls === values[i].cls && last.surface === values[i].surface) last.to = to;
    else out.push({ from, to, ...values[i] });
  });
  return out;
}

/** Surface from the tags the router returned with the route: exact, preferred over the tiles. */
export function runsFromOsm(osm: OsmInterval[], total: number, engineDistance?: number): SurfaceRun[] {
  const scale = engineDistance && total ? total / engineDistance : 1;
  return osm.map((iv) => ({ from: iv.from * scale, to: Math.min(total, iv.to * scale), cls: classifySurface(iv.tags), surface: iv.tags.surface ?? null }));
}

export function surfaceLengths(runs: SurfaceRun[]): Record<SurfaceClass, number> {
  const out = { paved: 0, gravel: 0, rough: 0, unknown: 0 };
  for (const r of runs) out[r.cls] += Math.max(0, r.to - r.from);
  return out;
}

export const surfaceAt = (runs: SurfaceRun[], d: number) => runs.find((r) => d >= r.from && d <= r.to) ?? null;

/** Reads one decoded tile; `points` are those of the ride that lie in it. */
export function readTile(data: ArrayBuffer | Uint8Array, z: number, x: number, y: number, points: RidePoint[]) {
  const { layers } = new VectorTile(new Pbf(new Uint8Array(data)));
  const local = (extent: number) => points.map((p) => tilePos(p.p, z)).map(([px, py]): [number, number] => [(px - x) * extent, (py - y) * extent]);
  // metres per tile unit at the tile's latitude
  const lat = points[0]?.p[1] ?? 49;
  const units = (extent: number, m: number) => (m * extent * 2 ** z) / (40075016.7 * Math.cos((lat * Math.PI) / 180));
  const along = (name: string, m: number) => {
    const extent = layers[name]?.extent ?? 4096;
    return nearestLines(layers[name], local(extent), units(extent, m));
  };
  const places: TripPlace[] = [];
  const poi = layers.cycle_poi;
  for (let i = 0; i < (poi?.length ?? 0); i++) {
    const f = poi.feature(i);
    const type = f.properties.type as TripPlaceType;
    if (!(type in GROUP)) continue; // parking and stations are not stops on the way
    const g = f.toGeoJSON(x, y, z).geometry;
    if (g.type !== 'Point') continue;
    const position = g.coordinates as LngLat;
    const text = (k: string) => (f.properties[k] ? String(f.properties[k]) : undefined);
    places.push({ id: text('osm') ?? `${type}:${position.join()}`, type, group: GROUP[type], name: text('name'), opening_hours: text('opening_hours'), position });
  }
  return {
    places,
    refs: along('cycle_routes', ON_ROUTE_M).map((p) => (p?.ref ? String(p.ref).split(';') : [])),
    ways: along('cycle_ways', ON_WAY_M).map((p) => ({ cls: (p?.class as SurfaceClass) ?? 'unknown', surface: p?.surface ? String(p.surface) : null })),
  };
}

let archive: PMTiles | null = null;

/** Tiles along the ride, a few at a time. Throws when the ride is too long or the archive is unavailable. */
export async function loadTripTiles(points: RidePoint[], z: number): Promise<TripTiles> {
  const source = (archive ??= new PMTiles(`${location.origin}/api/cycle/tiles.pmtiles`));
  const byTile = new Map<string, number[]>();
  points.forEach((p, i) => {
    const [x, y] = tilePos(p.p, z);
    const key = `${Math.floor(x)}/${Math.floor(y)}`;
    byTile.set(key, [...(byTile.get(key) ?? []), i]);
  });
  if (byTile.size > MAX_TILES) throw new Error('route too long for stops');
  const places = new Map<string, TripPlace>();
  const refs = new Map<string, number>();
  const ways = points.map(() => ({ cls: 'unknown' as SurfaceClass, surface: null as string | null }));
  const queue = [...byTile];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [x, y] = job[0].split('/').map(Number);
      const idx = job[1];
      const tile = await source.getZxy(z, x, y);
      if (!tile) continue; // nothing there, or outside the covered area
      const r = readTile(tile.data, z, x, y, idx.map((i) => points[i]));
      for (const p of r.places) places.set(p.id, p);
      r.refs.forEach((list) => list.forEach((ref) => refs.set(ref, (refs.get(ref) ?? 0) + 1)));
      r.ways.forEach((w, k) => {
        ways[idx[k]] = w;
      });
    }
  };
  try {
    await Promise.all(Array.from({ length: 6 }, worker));
  } catch (e) {
    archive = null; // the library remembers a failed header for good: start afresh next time
    throw e;
  }
  return {
    places: [...places.values()],
    refs: [...refs].filter(([, n]) => n >= points.length * REF_SHARE).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([ref]) => ref),
    surface: runsFromPoints(points, ways),
  };
}

const DAYS_CS: Record<string, string> = { Mo: 'Po', Tu: 'Út', We: 'St', Th: 'Čt', Fr: 'Pá', Sa: 'So', Su: 'Ne', PH: 'svátky', off: 'zavřeno', closed: 'zavřeno' };
/** OSM opening hours as they are, only with Czech day names: nothing is interpreted. */
export const openingHoursText = (v: string, lang: 'cs' | 'en') =>
  (lang === 'cs' ? v.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off|closed)\b/g, (m) => DAYS_CS[m]) : v).replace(/(\d|[A-Za-zÚČÁúčá]{2})-(?=\S)/g, '$1–').replace(/([;,])(?=\S)/g, '$1 ');
