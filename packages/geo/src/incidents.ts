import type { LngLat } from '@bce/shared';
import { haversine, makeLocalProjection, pointSegmentDistance } from './distance';

export interface OnRoute<T> {
  item: T;
  /** Metres from the route line. */
  distance: number;
  /** Metres from the route start to the nearest point (lines in order, one after another). */
  along: number;
}

/**
 * Points (traffic incidents) within `maxDist` metres of a route, ordered by where they occur
 * along it. A point near two parts of the route (an out-and-back) counts once, at its first pass.
 */
export function pointsOnRoute<T extends { position: LngLat }>(lines: LngLat[][], points: T[], maxDist = 30): OnRoute<T>[] {
  const all = lines.flat();
  if (!all.length || !points.length) return [];
  const proj = makeLocalProjection(all[0][1]);
  // bounding box of the route, grown by maxDist: cheap rejection of the city's other incidents
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of all) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  const dLon = proj.metersToDegLon(maxDist);
  const dLat = proj.metersToDegLat(maxDist);
  const out: OnRoute<T>[] = [];
  for (const item of points) {
    const [px, py] = item.position;
    if (px < w - dLon || px > e + dLon || py < s - dLat || py > n + dLat) continue;
    const p = proj.project(item.position);
    let travelled = 0;
    let hit: { distance: number; along: number } | null = null;
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = proj.project(line[i - 1]);
        const b = proj.project(line[i]);
        const d = pointSegmentDistance(p, a, b);
        if (d <= maxDist && (!hit || d < hit.distance - 1)) {
          // along = start of the segment + projection of the point onto it
          const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const t = segLen ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / segLen ** 2)) : 0;
          // first pass wins unless a later one is clearly closer (> 1 m)
          if (!hit) hit = { distance: d, along: travelled + t * haversine(line[i - 1], line[i]) };
          else hit = { distance: d, along: hit.along };
        }
        travelled += haversine(line[i - 1], line[i]);
      }
    }
    if (hit) out.push({ item, distance: Math.round(hit.distance), along: Math.round(hit.along) });
  }
  return out.sort((x, y) => x.along - y.along);
}
