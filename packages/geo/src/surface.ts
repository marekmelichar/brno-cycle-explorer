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
