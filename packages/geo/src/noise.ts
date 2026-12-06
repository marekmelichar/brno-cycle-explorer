import type { LngLat } from '@bce/shared';
import { interpolate } from './distance';
import { resample } from './slope';

/**
 * Traffic noise bands of the Brno strategic noise map 2022 (Lden, day-evening-night level, from
 * roads, railways and trams). Outside every band the level is below 50 dB ("quiet").
 * Colours go from calm green to purple; WHO recommends below 53 dB Lden for road traffic.
 */
export interface NoiseBand {
  id: string;
  /** Lower bound in dB Lden (inclusive); 0 for "quiet". */
  min: number;
  color: string;
}

export const NOISE_BANDS: NoiseBand[] = [
  { id: 'quiet', min: 0, color: '#16a34a' },
  { id: 'db50', min: 50, color: '#a3e635' },
  { id: 'db55', min: 55, color: '#facc15' },
  { id: 'db60', min: 60, color: '#f59e0b' },
  { id: 'db65', min: 65, color: '#ea580c' },
  { id: 'db70', min: 70, color: '#dc2626' },
  { id: 'db75', min: 75, color: '#991b1b' },
  { id: 'db80', min: 80, color: '#581c87' },
];
/** At or above this level a street counts as loud; below QUIET_BELOW as quiet. */
export const LOUD_FROM_DB = 65;
export const QUIET_BELOW_DB = 55;

export function noiseBand(db: number | null): NoiseBand {
  let b = NOISE_BANDS[0];
  if (db === null) return b;
  for (const x of NOISE_BANDS) if (db >= x.min) b = x;
  return b;
}

export interface ClassRun {
  coordinates: LngLat[];
  classId: string;
  length: number;
}

/**
 * Splits lines into runs of one class. `classify` is asked at the middle of every sub-segment
 * (samples at most `step` m apart); runs shorter than `minRun` join the previous run.
 */
export function classRuns(lines: LngLat[][], classify: (p: LngLat) => string, step = 10, minRun = 30): ClassRun[] {
  const out: ClassRun[] = [];
  for (const line of lines) {
    if (line.length < 2) continue;
    const s = resample(line, step);
    type Raw = { from: number; to: number; cls: string };
    const raw: Raw[] = [];
    for (let i = 0; i < s.length - 1; i++) {
      const cls = classify(interpolate(s[i].p, s[i + 1].p, 0.5));
      const last = raw[raw.length - 1];
      if (last && last.cls === cls) last.to = i + 1;
      else raw.push({ from: i, to: i + 1, cls });
    }
    const merged: Raw[] = [];
    for (const r of raw) {
      const last = merged[merged.length - 1];
      if (last && (last.cls === r.cls || s[r.to].d - s[r.from].d < minRun)) last.to = r.to;
      else merged.push({ ...r });
    }
    if (merged.length > 1 && s[merged[0].to].d - s[merged[0].from].d < minRun) {
      merged[1].from = merged[0].from;
      merged.shift();
    }
    for (const r of merged) out.push({ coordinates: s.slice(r.from, r.to + 1).map((x) => x.p), classId: r.cls, length: s[r.to].d - s[r.from].d });
  }
  return out;
}

export interface NoiseSummary {
  /** Metres per band id. */
  lengthByBand: Record<string, number>;
  /** Share of the length below QUIET_BELOW_DB / at or above LOUD_FROM_DB (0–1). */
  quietShare: number;
  loudShare: number;
}

export function summarizeNoise(runs: ClassRun[]): NoiseSummary {
  const lengthByBand = Object.fromEntries(NOISE_BANDS.map((b) => [b.id, 0]));
  let total = 0;
  for (const r of runs) {
    lengthByBand[r.classId] = (lengthByBand[r.classId] ?? 0) + r.length;
    total += r.length;
  }
  const share = (pred: (b: NoiseBand) => boolean) => (total ? NOISE_BANDS.filter(pred).reduce((a, b) => a + lengthByBand[b.id], 0) / total : 0);
  return { lengthByBand, quietShare: share((b) => b.min < QUIET_BELOW_DB), loudShare: share((b) => b.min >= LOUD_FROM_DB) };
}

// ------------------------------------------------------------------------------------------------
// Esri JSON polygons → GeoJSON. Esri rings carry no structure: outer rings are clockwise, holes
// counter-clockwise, all in one list. GeoJSON (and vector tiles) need each hole under its polygon.

/** Shoelace area in degrees², positive for counter-clockwise (x = lon, y = lat). */
export function ringArea(r: number[][]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
}

export function pointInRing(x: number, y: number, r: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bbox(r: number[][]): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of r) {
    if (x < a) a = x;
    if (y < b) b = y;
    if (x > c) c = x;
    if (y > d) d = y;
  }
  return [a, b, c, d];
}

/** Groups Esri rings into GeoJSON polygons (outer ring CCW, holes CW: RFC 7946 winding). */
export function esriRingsToMultiPolygon(rings: number[][][]): number[][][][] {
  const outers: Array<{ ring: number[][]; box: [number, number, number, number]; area: number; holes: number[][][] }> = [];
  const holes: number[][][] = [];
  for (const r of rings) {
    if (r.length < 4) continue;
    const a = ringArea(r);
    if (a < 0) outers.push({ ring: [...r].reverse(), box: bbox(r), area: -a, holes: [] }); // Esri outer = clockwise
    else if (a > 0) holes.push(r);
  }
  // smallest containing outer wins (handles islands inside holes)
  const bySize = [...outers].sort((p, q) => p.area - q.area);
  for (const h of holes) {
    const [x, y] = h[0];
    const owner = bySize.find((o) => x >= o.box[0] && x <= o.box[2] && y >= o.box[1] && y <= o.box[3] && pointInRing(x, y, o.ring));
    if (owner) owner.holes.push([...h].reverse());
  }
  return outers.map((o) => [o.ring, ...o.holes]);
}
