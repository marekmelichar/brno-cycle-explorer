import { thinLines, trackExposure, trackLines, trackSummary, type ExposureClass, type KnownWay, type Track } from '@bce/geo';
import type { LngLat } from '@bce/shared';

/** A finished ride in the diary. Made so that it can be sent to a server one day: a unique id and the time of the last change. */
export interface RideLog {
  v: 1;
  id: string;
  name: string;
  startedAt: string;
  endedAt: string;
  updatedAt: string;
  /** Metres and seconds of what was recorded. */
  distance: number;
  moving: number;
  elapsed: number;
  gaps: number;
  /** Metres of climbing; null until the heights of the terrain are read. */
  gain: number | null;
  /** Metres by how much the way has to do with cars; missing when no route with this was followed. */
  cars?: Record<ExposureClass, number>;
  /** A few points for the small picture in the list. */
  shape: LngLat[][];
  /** The cover photo made small for the list (data URL); missing = no photo. */
  thumb?: string | null;
}
export type FullRide = RideLog & { track: Track };

/** A ride being recorded, stored every few seconds: the phone may close the page at any time. */
export interface LiveRide {
  id: string;
  name: string;
  /** Milliseconds; the times of the track count from it. */
  startedAt: number;
  savedAt: number;
  track: Track;
  /** The routes followed so far, by their key; missing in a recording of an older version. */
  ways?: Record<string, KnownWay[]>;
}

/** Shorter is a try of the button, not a ride. */
export const MIN_RIDE_M = 200;
const SHAPE_POINTS = 80;

/** What is needed to go on with the recording after the page was closed. */
export type Recording = Pick<LiveRide, 'id' | 'name' | 'startedAt'>;

/** The routes followed during the ride, by their key. */
export type Ways = Record<string, KnownWay[]>;

/**
 * Seconds from the start of the recording to the moment a position was measured. Several positions may be delivered
 * at once, so the time of the delivery would be wrong. One from before the start or from the future is a wrong clock.
 */
export const trackTime = (startedAt: number, at: number, now: number) => (Math.min(now, Math.max(startedAt, at)) - startedAt) / 1000;

/** The ride for the diary; null when there is hardly any. */
export function buildRide(r: Recording, track: Track, ways: Ways = {}): FullRide | null {
  const sum = trackSummary(track);
  if (sum.distance < MIN_RIDE_M) return null;
  const time = (s: number) => new Date(r.startedAt + s * 1000).toISOString();
  const known = Object.values(ways).flat();
  const end = track[track.length - 1];
  return {
    v: 1, id: r.id, name: r.name, startedAt: time(track[0][0][2]), endedAt: time(end[end.length - 1][2]), updatedAt: new Date().toISOString(),
    ...sum, gain: null, ...(known.some((w) => w.cls !== 'unknown') && { cars: trackExposure(track, known) }), shape: thinLines(trackLines(track), SHAPE_POINTS), track,
  };
}
