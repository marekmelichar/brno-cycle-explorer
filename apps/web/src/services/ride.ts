import { bearingOnRoute, positionOnRoute, rideLeft, type RidePoint } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import type { ActiveRoute, Waypoint } from '../store/useAppStore';

/** Farther from the line than this (or than the GPS is sure) is off the route. */
const ON_ROUTE_M = 50;
/** A position less certain than this would only jump around the map. */
export const MAX_ACCURACY_M = 150;
export const FINISH_M = 40;
/** Below walking pace the direction from the GPS is noise. */
const MIN_HEADING_MS = 1.2;

export interface Fix {
  p: LngLat;
  accuracy: number;
  heading: number | null;
  speed: number | null;
}

export type RideSignal = 'waiting' | 'ok' | 'weak' | 'lost' | 'denied' | 'unavailable';

/** A ride in progress; the position never leaves the device. */
export interface Ride {
  /** Where to return: the route screen, or the planner. */
  fromTrip: boolean;
  signal: RideSignal;
  fix: Fix | null;
  /** Last known place on the route, metres from the start. */
  d: number | null;
  onRoute: boolean;
  /** Direction of the arrow and of the map. */
  bearing: number;
  /** The map moves with the rider. */
  follow: boolean;
}

export const newRide = (fromTrip: boolean, d: number | null = null): Ride => ({ fromTrip, signal: 'waiting', fix: null, d, onRoute: false, bearing: 0, follow: true });

/** The ride after a new position from the GPS. */
export function advanceRide(ride: Ride, points: RidePoint[], fix: Fix): Ride {
  if (fix.accuracy > MAX_ACCURACY_M) return { ...ride, signal: 'weak' };
  const at = positionOnRoute(points, fix.p, ride.d, Math.max(ON_ROUTE_M, Math.min(100, fix.accuracy)));
  const moving = fix.heading !== null && Number.isFinite(fix.heading) && (fix.speed ?? 0) >= MIN_HEADING_MS;
  return {
    ...ride,
    signal: 'ok',
    fix,
    d: at ? at.d : ride.d,
    onRoute: !!at,
    bearing: moving ? fix.heading! : at ? bearingOnRoute(points, at.d) : ride.bearing,
  };
}

/**
 * Metres and climbing to the end. Scaled to the numbers of the route screen: the router measures
 * the length and counts the climb a little differently than the evenly spaced points.
 */
export function remaining(trip: { points: RidePoint[]; distance: number; gain: number | null }, d: number | null): { distance: number; gain: number | null; finished: boolean } {
  const left = rideLeft(trip.points, d ?? 0);
  const all = rideLeft(trip.points, 0).gain;
  const distance = trip.distance * left.share;
  const gain = trip.gain === null || left.gain === null ? null : all ? trip.gain * Math.min(1, left.gain / all) : 0;
  return { distance, gain, finished: d !== null && distance <= FINISH_M };
}

// ---------- a phone may close the page in the background; the ride continues when it comes back ----------
const KEY = 'bce-ride';
const MAX_AGE_MS = 12 * 3600_000;
export interface StoredRide {
  at: number;
  route: ActiveRoute;
  waypoints: Waypoint[];
  d: number | null;
}

export function storeRide(r: Omit<StoredRide, 'at'>) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...r, at: Date.now() }));
  } catch {
    // full or blocked storage: only the recovery is lost
  }
}
export function readStoredRide(): StoredRide | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as StoredRide | null;
    return r && Array.isArray(r.route?.lines) && Date.now() - r.at < MAX_AGE_MS ? r : null;
  } catch {
    return null;
  }
}
export function forgetRide() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
}
