import { haversine } from '@bce/geo';
import type { ActiveRoute, Recording } from '@bce/ride';
import type { LngLat } from '@bce/shared';
import { currentRecording } from './rideLog';
import type { Waypoint } from '../store/useAppStore';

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
