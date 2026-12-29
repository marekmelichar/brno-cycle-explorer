import type { LngLat } from '@bce/shared';
import { destination, haversine } from './distance';

/** Typical ratio between a routed loop and the ideal circle (roads are not circles). */
export const LOOP_ROAD_FACTOR = 1.3;

/** Initial ring radius (m) for a loop of `target` metres. */
export const loopRadius = (target: number) => target / (2 * Math.PI * LOOP_ROAD_FACTOR);

/**
 * Helper points for a loop that starts and ends at `start` and heads out along `bearing`:
 * the ring's centre lies `radius` metres from the start in that direction, and three points sit on
 * the ring at 90° steps, so start → p1 → p2 → p3 → start goes round once (clockwise).
 */
export function loopWaypoints(start: LngLat, bearing: number, radius: number): LngLat[] {
  const centre = destination(start, bearing, radius);
  const back = (bearing + 180) % 360; // direction from the centre to the start
  return [1, 2, 3].map((k) => destination(centre, (back + k * 90) % 360, radius));
}

/** Next radius after a routed loop came out `actual` metres long (clamped to avoid wild jumps). */
export function rescaleRadius(radius: number, target: number, actual: number): number {
  const ratio = Math.min(2, Math.max(0.5, target / Math.max(1, actual)));
  return radius * ratio;
}

export const LOOP_DIRECTIONS = [
  { code: 'n', bearing: 0 },
  { code: 'e', bearing: 90 },
  { code: 's', bearing: 180 },
  { code: 'w', bearing: 270 },
] as const;

/** Where on the path a new point adds the least length: its future index and the metres added (straight lines). */
export function cheapestInsert(path: LngLat[], p: LngLat): { index: number; extra: number } {
  let best = { index: path.length, extra: path.length ? haversine(path[path.length - 1], p) : 0 };
  for (let i = 1; i < path.length; i++) {
    const extra = haversine(path[i - 1], p) + haversine(p, path[i]) - haversine(path[i - 1], path[i]);
    if (i === 1 || extra < best.extra) best = { index: i, extra };
  }
  return best;
}

/** The path with all places put in between its ends, always the one that adds the least first. */
export function insertPlaces(path: LngLat[], places: LngLat[]): LngLat[] {
  const out = [...path];
  const left = [...places];
  while (left.length) {
    const options = left.map((p) => cheapestInsert(out, p));
    const k = options.reduce((a, o, i) => (o.extra < options[a].extra ? i : a), 0);
    out.splice(options[k].index, 0, ...left.splice(k, 1));
  }
  return out;
}

/** Length of the path in straight lines (m). */
export const straightLength = (path: LngLat[]) => path.reduce((sum, p, i) => (i ? sum + haversine(path[i - 1], p) : 0), 0);

/** Routed length of a loop per metre of straight lines between its points: `LOOP_ROAD_FACTOR` is per metre of the ring. */
export const LOOP_LINE_FACTOR = (LOOP_ROAD_FACTOR * 2 * Math.PI) / (4 * Math.SQRT2);

/** A smaller ring only adds a detour next to the start: such a loop leads through the places alone. */
const MIN_RING = 200;

/** Closed loop through the places, widened by a ring of `radius` along `bearing`. */
export const loopThrough = (start: LngLat, places: LngLat[], bearing: number, radius: number): LngLat[] =>
  insertPlaces(radius < MIN_RING ? [start, start] : [start, ...loopWaypoints(start, bearing, radius), start], places);

/** Ring radius with which a loop through the places comes out `target` metres long; 0 when the places alone fill it. */
export function radiusThrough(start: LngLat, places: LngLat[], bearing: number, target: number, factor = LOOP_LINE_FACTOR): number {
  const length = (r: number) => straightLength(loopThrough(start, places, bearing, r)) * factor;
  if (length(0) >= target) return 0;
  let low = 0;
  let high = target / factor;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (length(mid) < target) low = mid;
    else high = mid;
  }
  return low < MIN_RING ? 0 : low;
}
