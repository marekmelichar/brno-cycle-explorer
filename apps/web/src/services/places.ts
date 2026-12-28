import { haversine } from '@bce/geo';
import type { LngLat } from '@bce/shared';

/** other = a favourite; there can be many of them, but one home and one work. */
export const PLACE_KINDS = ['home', 'work', 'other'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** One of the user's own destinations. Kept only in this browser (it includes the home address). */
export interface MyPlace {
  id: string;
  kind: PlaceKind;
  /** null = the default name of the kind, translated. */
  name: string | null;
  /** null = not set yet: the row offers to set it. */
  position: LngLat | null;
}

export const DEFAULT_PLACES: MyPlace[] = [
  { id: 'home', kind: 'home', name: null, position: null },
  { id: 'work', kind: 'work', name: null, position: null },
];
export const MAX_PLACES = 30;

/**
 * Places from before v11, when every place had a kind of its own choice and there was a climbing wall:
 * one home, one work, everything else that has a position becomes a favourite.
 */
export function toFavorites(saved: unknown): MyPlace[] {
  type Old = Omit<MyPlace, 'kind'> & { kind: string };
  const old = (Array.isArray(saved) ? saved : []).filter((p): p is Old => typeof p === 'object' && p !== null);
  const main = DEFAULT_PLACES.map((d) => {
    const same = old.filter((p) => p.kind === d.kind && p.position);
    return same.find((p) => p.id === d.id) ?? same[0] ?? d;
  });
  const rest = old
    .filter((p) => p.position && !main.includes(p as MyPlace))
    .map((p): MyPlace => ({ ...p, id: DEFAULT_PLACES.some((d) => d.id === p.id) ? `p-${p.id}` : p.id, kind: 'other', name: p.name ?? (p.kind === 'wall' ? 'Stěna' : null) }));
  return [...main.map((p, i) => ({ ...p, id: DEFAULT_PLACES[i].id }) as MyPlace), ...rest];
}

/** Closer than this counts as being there. */
export const ARRIVED_M = 100;
/** Streets are about 1.3× longer than the straight line. */
const DETOUR = 1.3;
const CITY_SPEED_MS = 16 / 3.6;

/**
 * Door-to-door time at 16 km/h, the one estimate used everywhere. The routers count a steady ride
 * without crossings (33 km/h for an e-bike), and each of them differently.
 */
export const rideTime = (distance: number) => distance / CITY_SPEED_MS;

/** Rough distance and time from the straight line: computed here, without a request to a router. */
export function estimateRide(from: LngLat, to: LngLat): { distance: number; duration: number } {
  const distance = haversine(from, to) * DETOUR;
  return { distance, duration: rideTime(distance) };
}

/** The place a planned route ends in: exactly the stored position, so a dragged end no longer counts. */
export function routeDestination(places: MyPlace[], waypoints: Array<{ position: LngLat }>): MyPlace | null {
  const end = waypoints.length >= 2 ? waypoints[waypoints.length - 1].position : null;
  if (!end) return null;
  return places.find((p) => p.position && p.position[0] === end[0] && p.position[1] === end[1]) ?? null;
}

/** The chosen start of a loop; a place that was deleted or has no position means my location. */
export function loopStart(from: string | null, places: MyPlace[]): 'here' | 'center' | MyPlace {
  if (from === 'center') return 'center';
  return places.find((p) => p.id === from && p.position) ?? 'here';
}

/** SVG path of an elevation profile (evenly spaced samples) in a w × h box; null when there is nothing to draw. */
export function profilePath(elevations: Array<number | null> | null | undefined, w: number, h: number): string | null {
  const v = (elevations ?? []).filter((e): e is number => e !== null && Number.isFinite(e));
  if (v.length < 2) return null;
  const min = Math.min(...v);
  // at least 40 m of range, so a flat ride does not look like a mountain stage
  const range = Math.max(40, Math.max(...v) - min);
  const step = Math.max(1, Math.floor(v.length / 160));
  const pts = v.map((e, i) => [i, e]).filter(([i]) => i % step === 0 || i === v.length - 1);
  return pts.map(([i, e], n) => `${n ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)} ${(h - ((e - min) / range) * h).toFixed(1)}`).join('');
}

/** First part of an address that is a name: a looked-up point can start with a bare house or road number. */
export const shortName = (name: string) => {
  const parts = name.split(',').map((p) => p.trim());
  return parts.find((p) => /\p{L}{2}/u.test(p)) ?? parts[0];
};
