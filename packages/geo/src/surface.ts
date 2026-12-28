import type { LngLat, RouteCandidate } from '@bce/shared';
import { haversine } from './distance';
import rules from './surface-rules.json';

/** How a way rides, derived from OSM tags. "unknown" = OSM does not say; it is never guessed. */
export type SurfaceClass = 'paved' | 'gravel' | 'rough' | 'unknown';
export const SURFACE_CLASSES: SurfaceClass[] = ['paved', 'gravel', 'rough', 'unknown'];

const ORDER: SurfaceClass[] = ['paved', 'gravel', 'rough'];

function classOf(value: string): SurfaceClass {
  return ORDER.find((c) => (rules.surface as Record<string, string[]>)[c].includes(value)) ?? 'unknown';
}

/**
 * Surface class of an OSM way. The rules live in surface-rules.json, which the tile build
 * (tiles/CycleProfile.java) reads as well; both are checked against test/surface-cases.json.
 *
 * - No `surface` tag, or a value the rules do not know → "unknown". `highway`, `tracktype` and
 *   `smoothness` alone never decide.
 * - Several values ("asphalt;gravel") → the worst one; one unknown value makes the whole unknown.
 * - `tracktype` and `smoothness` only refine a surface that is there.
 */
export function classifySurface(tags: { surface?: string | null; smoothness?: string | null; tracktype?: string | null }): SurfaceClass {
  const values = (tags.surface ?? '').split(';').map((v) => v.trim()).filter(Boolean);
  if (!values.length) return 'unknown';
  const classes = values.map((v) =>
    rules.gravelWhenFirm.surface.includes(v) && rules.gravelWhenFirm.tracktype.includes(tags.tracktype ?? '') ? 'gravel' : classOf(v),
  );
  if (classes.includes('unknown')) return 'unknown';
  if (rules.roughSmoothness.includes(tags.smoothness ?? '')) return 'rough';
  const worst = classes.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a));
  return worst === 'gravel' && rules.roughTracktype.includes(tags.tracktype ?? '') ? 'rough' : worst;
}

// A rough cobbled road is still solid. Do not infer surfacing from smoothness or track grade.
const solid = new Set([...rules.surface.paved, 'cobblestone', 'cobblestone:flattened',
  'unhewn_cobblestone', 'brick', 'cement', 'paving_stones:20', 'paving_stones:30']);

/** Require continuous explicit coverage, including the return leg. */
export function pavedOnly({ distance, osm }: Pick<RouteCandidate, 'distance' | 'osm'>): boolean {
  if (!Number.isFinite(distance) || distance <= 0 || !osm?.length) return false;
  let end = 0;
  for (const segment of osm) {
    if (segment.from !== end || !Number.isFinite(segment.to) || segment.to <= end ||
        !segment.tags?.surface?.split(';').every(tag => solid.has(tag.trim())) || segment.tags.highway === 'steps' || segment.tags.route === 'ferry') return false;
    end = segment.to;
  }
  return end === distance;
}

/** Check snapped endpoints and intermediate waypoints in riding order, not just near any leg. */
export function pavedTransfer(c: RouteCandidate, points: LngLat[]): boolean {
  if (!pavedOnly(c) || points.length < 2 || c.coordinates.length < 2) return false;
  const within = (a: LngLat, b: LngLat) => haversine(a, b) <= 30;
  if (!within(points[0], c.coordinates[0]) || !within(points[points.length - 1], c.coordinates[c.coordinates.length - 1])) return false;
  let index = 0;
  for (const point of points.slice(1, -1)) {
    while (index < c.coordinates.length && !within(point, c.coordinates[index])) index++;
    if (index === c.coordinates.length) return false;
  }
  return true;
}
