import type { TFunction } from 'i18next';
import { destination, haversine, interpolate, loopRadius, type ExposureClass } from '@bce/geo';
import type { AppConfig, LngLat, RouteCandidate } from '@bce/shared';
import type { ActiveRoute } from '../store/useAppStore';
import { fmtDistance } from './format';

/** Candidate variant label in the UI language (server sends Czech text + a language-neutral code). */
export function variantLabel(c: Pick<RouteCandidate, 'variant' | 'variantCode' | 'alternative'>, t: TFunction): string {
  if (!c.variantCode) return c.variant;
  const base = t(`variants.${c.variantCode.replace('.', '_')}`, { defaultValue: c.variant });
  return c.alternative ? t('variants.alt', { label: base, n: c.alternative }) : base;
}

export const engineLabel = (e: { id: string; label: string }, t: TFunction) => t(`engines.${e.id}`, { defaultValue: e.label });

/** Short description of the enabled engines, e.g. "BRouter (cycling profiles on OSM) · Valhalla (bicycle profile)". */
export function enginesDescription(config: AppConfig | undefined, t: TFunction): string {
  if (!config) return '';
  const ids = config.routing.engines.map((e) => e.id);
  if (!ids.length) return config.routing.description;
  return ids.map((id) => (id === 'brouter' ? t('engines.descBrouter') : id === 'valhalla' ? t('engines.descValhalla') : id)).join(' · ');
}

export type VariantBadge = 'shortest' | 'quietest' | 'flattest';
export interface VariantFacts {
  id: string;
  distance: number;
  gain: number | null;
  noise?: RouteCandidate['noise'];
}

/** The one with the lowest value, when it beats the second one by at least the margin. */
function clearBest(list: Array<{ id: string; v: number }>, margin: (best: number) => number): string | null {
  if (list.length < 2) return null;
  const [a, b] = [...list].sort((x, y) => x.v - y.v);
  return b.v - a.v >= margin(a.v) ? a.id : null;
}

/** What each variant is clearly the best in; a difference nobody would notice on the bike earns nothing. */
export function variantBadges(list: VariantFacts[]): Map<string, VariantBadge[]> {
  const out = new Map<string, VariantBadge[]>(list.map((v) => [v.id, []]));
  const give = (id: string | null, b: VariantBadge) => id !== null && out.get(id)!.push(b);
  give(clearBest(list.map((v) => ({ id: v.id, v: v.distance })), (d) => d * 0.02), 'shortest');
  // share of the length above minus below the noise limits: 10 points clearly less noise
  const noisy = list.filter((v) => v.noise);
  give(clearBest(noisy.map((v) => ({ id: v.id, v: v.noise!.loudShare - v.noise!.quietShare })), () => 0.1), 'quietest');
  // comparable only when every variant has heights
  if (list.every((v) => v.gain !== null)) give(clearBest(list.map((v) => ({ id: v.id, v: v.gain! })), () => 10), 'flattest');
  return out;
}

/** Name of a variant for choosing: what it is best in, a loop by its direction, otherwise its character. */
export function variantTitle(c: Pick<RouteCandidate, 'variant' | 'variantCode' | 'alternative'>, badges: VariantBadge[], t: TFunction): string {
  if (c.variantCode?.startsWith('loop.')) return variantLabel(c, t);
  if (badges.length) {
    const text = badges.map((b) => t(`variantBadge.${b}`)).join(t('variantBadge.and'));
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  const base = c.variantCode ? t(`variantName.${c.variantCode.replace('.', '_')}`, { defaultValue: variantLabel({ ...c, alternative: 0 }, t) }) : c.variant;
  return c.variantCode && c.alternative ? `${base} ${c.alternative + 1}` : base;
}

/** More choices than this do not help. */
const SHOWN_VARIANTS = 3;

/** The best few, or all of them when the chosen one is not among the best. */
export function shownVariants<T extends { c: { id: string } }>(list: T[], selectedId: string | null): T[] {
  return list.findIndex((x) => x.c.id === selectedId) >= SHOWN_VARIANTS ? list : list.slice(0, SHOWN_VARIANTS);
}

export interface VariantNumbers {
  duration: number;
  gain: number | null;
  exposure: Record<ExposureClass, number> | null;
}

/** Share of the way off the traffic; `atLeast` when a noticeable part of the way is not known. */
export function carFreeShare(exposure: Record<ExposureClass, number>): { pct: number; atLeast: boolean } {
  const total = Object.values(exposure).reduce((a, b) => a + b, 0);
  if (!total) return { pct: 0, atLeast: false };
  return { pct: Math.round((exposure.car_free / total) * 100), atLeast: exposure.unknown / total > 0.05 };
}

/** What changes with the other variant, in words; only differences one would notice on the bike. */
export function variantDifference(v: VariantNumbers, chosen: VariantNumbers, t: TFunction): string {
  const parts: string[] = [];
  // the shown times are rounded: the difference has to agree with them
  const min = Math.round(v.duration / 60) - Math.round(chosen.duration / 60);
  if (min) parts.push(t(min < 0 ? 'planner.diff.faster' : 'planner.diff.slower', { n: Math.abs(min) }));
  if (v.gain !== null && chosen.gain !== null) {
    const m = Math.round(v.gain) - Math.round(chosen.gain);
    if (Math.abs(m) >= 10) parts.push(t(m < 0 ? 'planner.diff.lessClimb' : 'planner.diff.moreClimb', { m: Math.abs(m) }));
  }
  if (v.exposure && chosen.exposure && !carFreeShare(v.exposure).atLeast && !carFreeShare(chosen.exposure).atLeast) {
    const m = v.exposure.road - chosen.exposure.road;
    if (Math.abs(m) >= 100) parts.push(t(m < 0 ? 'planner.diff.lessRoad' : 'planner.diff.moreRoad', { d: fmtDistance(Math.round(Math.abs(m) / 100) * 100) }));
  }
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Up to `n` places along a line, evenly by distance and away from its ends. */
function placesAlong(line: LngLat[], n: number): LngLat[] {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + haversine(line[i - 1], line[i]));
  const total = at[at.length - 1];
  const out: LngLat[] = [];
  let i = 1;
  for (let k = 1; k <= n; k++) {
    const d = (total * k) / (n + 1);
    while (i < line.length - 1 && at[i] < d) i++;
    const len = at[i] - at[i - 1];
    out.push(len ? interpolate(line[i - 1], line[i], (d - at[i - 1]) / len) : line[i]);
  }
  return out;
}

/** One place per line for its label: where the line is farthest from all the others. */
export function labelPoints(lines: LngLat[][]): LngLat[] {
  const places = lines.map((l) => placesAlong(l, 60));
  return places.map((own, i) => {
    const others = places.flatMap((p, j) => (j === i ? [] : p));
    if (!others.length) return own[Math.floor(own.length / 2)];
    let best = own[0];
    let bestD = -1;
    for (const p of own) {
      const d = Math.min(...others.map((o) => haversine(p, o)));
      if (d > bestD) [best, bestD] = [p, d];
    }
    return best;
  });
}

/** The area where loops of a length lie: their rings reach about a third of the length from the start. */
export function loopsArea(start: LngLat, length: number): [number, number, number, number] {
  const r = 2 * loopRadius(length);
  const [w, s, e, n] = [destination(start, 270, r)[0], destination(start, 180, r)[1], destination(start, 90, r)[0], destination(start, 0, r)[1]];
  return [w, s, e, n];
}

/** The calculated variant as the route shown on the map. */
export const routeOfCandidate = (c: RouteCandidate, t: TFunction): ActiveRoute => ({
  kind: 'calculated',
  name: t('planner.plannedName'),
  lines: [c.coordinates],
  elevations: c.elevation,
  meta: { variant: variantLabel(c, t) },
  osm: c.osm ?? null,
  engineDistance: c.distance,
  turns: c.turns ?? null,
  variantCode: c.variantCode,
  ...(c.variantCode === 'brouter.asphalt' ? { strictAsphalt: true } : {}),
});
