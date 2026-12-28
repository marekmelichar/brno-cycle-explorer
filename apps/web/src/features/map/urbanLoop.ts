import { asphaltTransfer, haversine } from '@bce/geo';
import type { LngLat, RouteCandidate, RouteResponse } from '@bce/shared';
import { rideTime } from '../../services/places';
import type { UrbanSpot } from './urbanSpots';

export const MAX_STOPS = 4;
const RESERVE = 5;
const MIN_STOP = 5;

export interface UrbanPlan {
  budget: number;
  strict: boolean;
  stops: UrbanSpot[];
  route: RouteCandidate;
  riding: number;
  pauses: number[];
  warnings: string[];
}

// Enumerate at most 64 ordered paths. Keep the shortest geographic tour of each
// subset for the router. Only street routes, never straight lines, set the budget.
export function tours(home: LngLat, selected: UrbanSpot[]) {
  const spots = [...new Set(selected.filter(s => !s.approximate))];
  if (spots.length > MAX_STOPS) throw new RangeError('Too many stops');
  const best = new Map<number, { stops: UrbanSpot[]; length: number }>();
  function visit(from: LngLat, stops: UrbanSpot[], mask: number, distance: number) {
    spots.forEach((spot, i) => {
      const bit = 1 << i;
      if (mask & bit) return;
      const next = [...stops, spot];
      const travelled = distance + haversine(from, spot.position);
      const length = travelled + haversine(spot.position, home);
      if (length < (best.get(mask | bit)?.length ?? Infinity)) best.set(mask | bit, { stops: next, length });
      visit(spot.position, next, mask | bit, travelled);
    });
  }
  visit(home, [], 0, 0);
  return [...best.values()].sort((a, b) => b.stops.length - a.stops.length || a.length - b.length);
}

export async function planHour(home: LngLat, selected: UrbanSpot[], route: (points: LngLat[]) => Promise<RouteResponse>, signal: AbortSignal, budget = 60, strict = false): Promise<UrbanPlan | null> {
  for (const { stops } of tours(home, selected)) {
    signal.throwIfAborted();
    const res = await route([home, ...stops.map(s => s.position)]);
    signal.throwIfAborted();
    const minutes = (c: RouteCandidate) => Math.ceil(Math.max(rideTime(c.distance), c.duration) / 60);
    for (const c of [...res.candidates].sort((a, b) => minutes(a) - minutes(b))) {
      if (strict && !asphaltTransfer(c, [home, ...stops.map(s => s.position), home])) continue;
      if (!(c.distance > 0) || c.coordinates.length < 2 ||
          [c.coordinates[0], c.coordinates[c.coordinates.length - 1]].some(p => haversine(home, p) > 150)) continue;
      const riding = minutes(c);
      const available = budget - RESERVE - riding;
      if (!Number.isFinite(riding) || available < MIN_STOP * stops.length) continue;
      const pauses = stops.map((_, i) => Math.floor(available / stops.length) + Number(i < available % stops.length));
      return { budget, strict, route: c, riding, pauses, stops, warnings: res.warnings };
    }
  }
  return null;
}
