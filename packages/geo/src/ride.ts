import type { LngLat } from '@bce/shared';
import { bearing, haversine, interpolate, makeLocalProjection } from './distance';
import { elevationStats } from './gpx';

/** One of the evenly spaced points of a ride: position, metres from the start, metres above sea level. */
export interface RidePoint {
  p: LngLat;
  d: number;
  e: number | null;
}

/** Evenly spaced points along the route (gaps between track segments have no length). */
export function samplePoints(lines: LngLat[][], spacing: number, maxPoints = 800): RidePoint[] {
  const segs: Array<{ a: LngLat; b: LngLat; d: number; len: number }> = [];
  let total = 0;
  for (const l of lines)
    for (let i = 1; i < l.length; i++) {
      const len = haversine(l[i - 1], l[i]);
      if (len > 0) segs.push({ a: l[i - 1], b: l[i], d: total, len });
      total += len;
    }
  if (!segs.length) return [];
  const n = Math.min(maxPoints - 1, Math.max(1, Math.round(total / spacing)));
  const out: RidePoint[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const d = (total * i) / n;
    while (k < segs.length - 1 && segs[k].d + segs[k].len < d) k++;
    const s = segs[k];
    out.push({ p: interpolate(s.a, s.b, Math.min(1, Math.max(0, (d - s.d) / s.len))), d, e: null });
  }
  return out;
}

/** Linear interpolation in a table sorted by distance. */
function valueAt(table: Array<[number, number]>, d: number): number {
  let lo = 0;
  let hi = table.length - 1;
  if (d <= table[0][0]) return table[0][1];
  if (d >= table[hi][0]) return table[hi][1];
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (table[m][0] <= d) lo = m;
    else hi = m;
  }
  const [d0, e0] = table[lo];
  const [d1, e1] = table[hi];
  return d1 > d0 ? e0 + ((e1 - e0) * (d - d0)) / (d1 - d0) : e1;
}

/**
 * Heights for the points from the route's own elevations: one per vertex, or evenly spaced along the
 * route when the count differs (Valhalla). Null when less than 90 % of them are known.
 */
export function withRouteElevations(points: RidePoint[], lines: LngLat[][], elevations: Array<number | null> | null): RidePoint[] | null {
  if (!elevations || !points.length) return null;
  const vertices = lines.reduce((a, l) => a + l.length, 0);
  const total = points[points.length - 1].d;
  const table: Array<[number, number]> = [];
  const put = (d: number, e: number | null) => {
    if (e !== null && Number.isFinite(e)) table.push([d, e]);
  };
  if (elevations.length === vertices) {
    let d = 0;
    let i = 0;
    for (const l of lines)
      l.forEach((c, k) => {
        if (k) d += haversine(l[k - 1], c);
        put(d, elevations[i++]);
      });
  } else elevations.forEach((e, i) => put((total * i) / Math.max(1, elevations.length - 1), e));
  if (table.length < 2 || table.length < elevations.length * 0.9) return null;
  return points.map((x) => ({ ...x, e: valueAt(table, x.d) }));
}

/** Moving average over ± window metres, so single bumps in the height data do not look like walls. */
export function smoothElevations(points: RidePoint[], window = 60): RidePoint[] {
  let lo = 0;
  let hi = 0;
  return points.map((x) => {
    while (points[lo].d < x.d - window) lo++;
    while (hi < points.length - 1 && points[hi + 1].d <= x.d + window) hi++;
    const v = points.slice(lo, hi + 1).map((q) => q.e).filter((e): e is number => e !== null);
    return { ...x, e: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  });
}

/** Index of the point nearest to a distance (the points are evenly spaced). */
export function indexAt(points: RidePoint[], d: number): number {
  const total = points[points.length - 1]?.d ?? 0;
  return total ? Math.min(points.length - 1, Math.max(0, Math.round((d / total) * (points.length - 1)))) : 0;
}

/** Mean gradient (%) over ± half metres around a point; null without heights. */
export function gradeAt(points: RidePoint[], i: number, half = 100): number | null {
  let a = i;
  let b = i;
  while (a > 0 && points[i].d - points[a].d < half) a--;
  while (b < points.length - 1 && points[b].d - points[i].d < half) b++;
  const [x, y] = [points[a], points[b]];
  return x.e === null || y.e === null || y.d <= x.d ? null : ((y.e - x.e) / (y.d - x.d)) * 100;
}

export interface KeyClimb {
  from: number;
  to: number;
  grade: number;
}

/** The hardest 500 m of the ride: the steepest mean climb; null when nothing reaches minGrade. */
export function keyClimb(points: RidePoint[], length = 500, minGrade = 4): KeyClimb | null {
  let best: KeyClimb | null = null;
  let b = 0;
  for (let a = 0; a < points.length; a++) {
    while (b < points.length && points[b].d - points[a].d < length - 0.5) b++;
    if (b >= points.length) break;
    const [x, y] = [points[a], points[b]];
    if (x.e === null || y.e === null) continue;
    const grade = ((y.e - x.e) / (y.d - x.d)) * 100;
    if (grade >= minGrade && (!best || grade > best.grade)) best = { from: x.d, to: y.d, grade };
  }
  return best;
}

export interface SteepRun {
  from: number;
  to: number;
}

/** From this gradient (%) a climb is worth a warning: an everyday rider changes down. */
export const STEEP_GRADE = 6;

/** Steep climbs in the direction of the ride; short breaks are bridged, single bumps left out. */
export function steepRuns(points: RidePoint[], minGrade = STEEP_GRADE, minLength = 100, maxGap = 120): SteepRun[] {
  const out: SteepRun[] = [];
  points.forEach((x, i) => {
    const grade = gradeAt(points, i, 50);
    if (grade === null || grade < minGrade) return;
    const last = out.at(-1);
    if (last && x.d - last.to <= maxGap) last.to = x.d;
    else out.push({ from: x.d, to: x.d });
  });
  return out.filter((r) => r.to - r.from >= minLength);
}

export interface RoutePass {
  /** Where along the route, and how far from it (m). */
  d: number;
  off: number;
}

/** Places where the route passes within `within` metres of a position; one per ride past it. */
export function routePasses(points: RidePoint[], pos: LngLat, within: number): RoutePass[] {
  const { project } = makeLocalProjection(pos[1]);
  const [px, py] = project(pos);
  const out: RoutePass[] = [];
  let prev = points.length ? project(points[0].p) : null;
  for (let i = 1; i < points.length && prev; i++) {
    const cur = project(points[i].p);
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - prev[0]) * dx + (py - prev[1]) * dy) / len2)) : 0;
    const off = Math.hypot(prev[0] + t * dx - px, prev[1] + t * dy - py);
    prev = cur;
    if (off > within) continue;
    const d = points[i - 1].d + t * (points[i].d - points[i - 1].d);
    const last = out[out.length - 1];
    // the same ride past the place, also when the line leaves the circle for a moment
    if (last && d - last.d < 500) {
      if (off < last.off) Object.assign(last, { d, off });
    } else out.push({ d, off });
  }
  return out;
}

/** Nearest place on the route to a clicked position (m from the start). */
export function nearestOnRoute(points: RidePoint[], pos: LngLat): number {
  const hits = routePasses(points, pos, Infinity);
  return hits.length ? hits.reduce((a, b) => (b.off < a.off ? b : a)).d : 0;
}

export type StopGroup = 'water' | 'food' | 'service';
export interface StopPlace<T extends string = string> {
  id: string;
  type: T;
  group: StopGroup;
  name?: string;
  opening_hours?: string;
  position: LngLat;
}
export interface RideStop<T extends string = string> {
  /** First ride past the stop; later ones are in `again`. */
  d: number;
  again: number[];
  main: StopPlace<T>;
  /** Everything within the same ~150 m of the route, nearest first. */
  places: Array<StopPlace<T>>;
}

/**
 * A short list of places worth stopping at. Places close together make one stop; a stop with water
 * and food beats a single pub, and stops are kept apart, so a city does not fill the whole list.
 */
export function pickStops<T extends string>(points: RidePoint[], places: Array<StopPlace<T>>, opts: { within?: number; max?: number } = {}): Array<RideStop<T>> {
  const total = points[points.length - 1]?.d ?? 0;
  if (!total) return [];
  const within = opts.within ?? 60;
  const max = opts.max ?? Math.min(8, Math.max(2, Math.round(total / 4000)));
  // nobody stops right after leaving
  const afterStart = Math.min(1000, total * 0.1);
  const minGap = Math.max(500, total / 14);
  const hits = places
    .map((place) => ({ place, passes: routePasses(points, place.position, within) }))
    .filter((h) => h.passes.length && h.passes[0].d >= afterStart)
    .map((h) => ({ ...h, d: h.passes[0].d, off: h.passes[0].off }))
    .sort((a, b) => a.d - b.d);
  const worth = { food: 3, water: 3, service: 1.5 };
  const value = (h: (typeof hits)[number]) => worth[h.place.group] + (h.place.name ? 1 : 0) + (h.place.opening_hours ? 0.5 : 0) - h.off / within;
  const candidates = hits.map((h) => {
    const near = hits.filter((x) => Math.abs(x.d - h.d) <= 75);
    const best = (g: StopGroup) => Math.max(0, ...near.filter((x) => x.place.group === g).map(value));
    return { h, near, score: value(h) + best('food') + best('water') + best('service') };
  });
  const picked: typeof candidates = [];
  for (const c of candidates.sort((a, b) => b.score - a.score || a.h.d - b.h.d)) {
    if (picked.length >= max) break;
    if (picked.every((p) => Math.abs(p.h.d - c.h.d) >= minGap)) picked.push(c);
  }
  return picked
    .sort((a, b) => a.h.d - b.h.d)
    .map(({ h, near }) => ({
      d: h.d,
      again: h.passes.slice(1).map((p) => p.d),
      main: h.place,
      places: [h, ...near.filter((x) => x !== h).sort((a, b) => a.off - b.off)].map((x) => x.place),
    }));
}

/**
 * Where on the route the rider is. A route can pass the same place more than once (a loop, there
 * and back), so the pass that continues from `prev` wins: a jump ahead costs a little, going back
 * costs more. Null when the route is farther than `within` metres.
 */
export function positionOnRoute(points: RidePoint[], pos: LngLat, prev: number | null, within: number): RoutePass | null {
  const { project } = makeLocalProjection(pos[1]);
  const [px, py] = project(pos);
  let best: (RoutePass & { cost: number }) | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = project(points[i - 1].p);
    const b = project(points[i].p);
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0;
    const off = Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py);
    if (off > within) continue;
    const d = points[i - 1].d + t * (points[i].d - points[i - 1].d);
    const step = d - (prev ?? 0);
    const cost = off + (step >= 0 ? 0.1 * step : -0.3 * step);
    if (!best || cost < best.cost) best = { d, off, cost };
  }
  return best && { d: best.d, off: best.off };
}

/** What is left from a place on the route: share of its length and metres of climbing (null without heights). */
export function rideLeft(points: RidePoint[], d: number): { share: number; gain: number | null } {
  const total = points[points.length - 1]?.d ?? 0;
  if (!total) return { share: 0, gain: null };
  const rest = points.slice(indexAt(points, d)).map((x) => x.e);
  const known = points.some((x) => x.e !== null);
  return { share: Math.max(0, Math.min(1, 1 - d / total)), gain: known ? elevationStats(rest)?.gain ?? 0 : null };
}

/** Direction of travel (0–360°) at a place on the route, over the next `ahead` metres. */
export function bearingOnRoute(points: RidePoint[], d: number, ahead = 40): number {
  const a = Math.min(indexAt(points, d), points.length - 2);
  let b = a + 1;
  while (b < points.length - 1 && points[b].d - points[a].d < ahead) b++;
  return bearing(points[a].p, points[b].p);
}
