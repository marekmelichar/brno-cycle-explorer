import { bearingOnRoute, haversine, indexAt, positionOnRoute, rideLeft, type RidePoint } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { currentRecording, type Recording } from './rideLog';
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

/** A ride in progress; the position leaves the device only as the start of a recalculated route. */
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
  /** Places still to visit after a recalculation, the destination last; null = by the plan. */
  targets: LngLat[] | null;
  /** The planned route, while a recalculated one is ridden; it returns when the ride ends. */
  planned: ActiveRoute | null;
}

export const newRide = (fromTrip: boolean, d: number | null = null, rest: Partial<Pick<Ride, 'targets' | 'planned'>> = {}): Ride => ({ fromTrip, signal: 'waiting', fix: null, d, onRoute: false, bearing: 0, follow: true, targets: null, planned: null, ...rest });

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

/** Off the route for this long before anything happens: a crossing or a bad fix is not a mistake. */
export const OFF_ROUTE_MS = 8000;
const REROUTE_EVERY_MS = 30_000;
/** After a new route it takes this much of a move to ask for another one: a rider on a break does not. */
const REROUTE_MOVED_M = 50;

/** The last recalculation; ok = its route was used. */
export interface RerouteTry {
  at: number;
  p: LngLat;
  ok: boolean;
}

/** Whether the rider left a route that can be recalculated. Before reaching the planned route nothing is wrong: they are on the way to it. */
export const leftRoute = (ride: Ride, finished: boolean) => ride.signal === 'ok' && !ride.onRoute && !finished && (ride.d !== null || ride.planned !== null);

/** Whether to recalculate now without being asked. */
export const rerouteDue = (s: { offMs: number; now: number; p: LngLat; last: RerouteTry | null }) =>
  s.offMs >= OFF_ROUTE_MS && (!s.last || (s.now - s.last.at >= REROUTE_EVERY_MS && (!s.last.ok || haversine(s.last.p, s.p) >= REROUTE_MOVED_M)));

/** Whether the map has to follow; standing still or the noise of the GPS is no reason to draw it again. */
export const cameraMoves = (from: { p: LngLat; bearing: number }, to: { p: LngLat; bearing: number }) =>
  haversine(from.p, to.p) >= 3 || Math.abs(((to.bearing - from.bearing + 540) % 360) - 180) >= 5;

/** The black screen comes this long after the last touch. */
export const SAVER_AWAKE_MS = 12_000;
/** Lit from here to the turn: about half a minute at 25 km/h, the voice announces it later. */
const SAVER_TURN_M = 200;

/** Whether the screen may go black: nothing to see, nothing to solve and nobody touching it. */
export const saverSleeps = (s: { idle: number; turn: number | null; problem: boolean; finished: boolean }) =>
  s.idle >= SAVER_AWAKE_MS && !s.problem && !s.finished && (s.turn === null || s.turn > SAVER_TURN_M);

/** Farther than this from the line, a point of the plan is not looked for on it (points snap to the nearest street). */
const TARGET_WITHIN_M = 300;
/** A loop has only its start: this many places along it keep its shape. */
const LOOP_PLACES = 6;

/** Where the ride leads: the points of the plan after the start and the end of the line, or places along a loop. */
export function rideTargets(points: RidePoint[], waypoints: Waypoint[]): LngLat[] {
  const total = points[points.length - 1].d;
  const end = points[points.length - 1].p;
  const along = Array.from({ length: LOOP_PLACES }, (_, i) => points[indexAt(points, (total * (i + 1)) / (LOOP_PLACES + 1))]);
  if (waypoints.length >= 2 && waypoints.slice(1).every((w) => w.spot) && haversine(waypoints[0].position, end) < TARGET_WITHIN_M) {
    // the places of a loop are in the order of the route, not of the plan
    const spots = waypoints.slice(1).map(({ position: p }) => ({ p, d: positionOnRoute(points, p, 0, TARGET_WITHIN_M)?.d ?? total }));
    return [...[...along, ...spots].sort((a, b) => a.d - b.d).map((x) => x.p), end];
  }
  if (waypoints.length >= 2) return [...waypoints.slice(1, haversine(waypoints[waypoints.length - 1].position, end) < TARGET_WITHIN_M ? -1 : undefined).map((w) => w.position), end];
  return [...along.map((x) => x.p), end];
}

/** Targets that are still ahead of a place on the route; the destination always stays. */
export function remainingTargets(points: RidePoint[], targets: LngLat[], d: number | null): LngLat[] {
  let at = 0;
  return targets.filter((p, i) => {
    if (i === targets.length - 1) return true;
    const pass = positionOnRoute(points, p, at, TARGET_WITHIN_M);
    if (pass) at = pass.d;
    return !pass || pass.d > (d ?? 0);
  });
}

// ---------- a phone may close the page in the background; the ride continues when it comes back ----------
const KEY = 'bce-ride';
const MAX_AGE_MS = 12 * 3600_000;
export interface StoredRide {
  at: number;
  route: ActiveRoute;
  waypoints: Waypoint[];
  d: number | null;
  targets?: LngLat[] | null;
  planned?: ActiveRoute | null;
  /** The recording for the diary; missing in a ride started by an older version. */
  log?: Recording | null;
}

export function storeRide(r: Omit<StoredRide, 'at' | 'log'>) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...r, log: currentRecording(), at: Date.now() }));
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
