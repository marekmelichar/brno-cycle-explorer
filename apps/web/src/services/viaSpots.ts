import { cheapestInsert, haversine } from '@bce/geo';
import type { UrbanSpot } from '../features/map/urbanSpots';
import type { Waypoint } from '../store/useAppStore';
import { estimateRide } from './places';

export interface ViaOption {
  spot: UrbanSpot;
  /** Estimated metres: from the start, or added to the way between fixed points. */
  distance: number;
}

/**
 * Spots for the plan, the nearest first. Measured against the points of the plan without the chosen
 * spots, so the list does not move under the finger with every choice.
 */
export function viaOptions(spots: UrbanSpot[], waypoints: Waypoint[], roundTrip: boolean): { detour: boolean; list: ViaOption[] } {
  if (!waypoints.length) return { detour: false, list: [] };
  const fixed = waypoints.filter((w, i) => i === 0 || !w.spot).map((w) => w.position);
  const detour = fixed.length > 1;
  const path = detour && roundTrip ? [...fixed, fixed[0]] : fixed;
  const factor = estimateRide([0, 0], [1, 0]).distance / haversine([0, 0], [1, 0]);
  const list = spots
    .filter((s) => !s.approximate)
    .map((spot) => ({ spot, distance: cheapestInsert(path, spot.position).extra * factor }))
    .sort((a, b) => a.distance - b.distance);
  return { detour, list };
}
