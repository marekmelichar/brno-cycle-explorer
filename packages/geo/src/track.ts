import type { LngLat } from '@bce/shared';
import { haversine, makeLocalProjection } from './distance';

/** Longitude, latitude, seconds from the start of the ride. */
export type TrackFix = [number, number, number];
/** What was really ridden; a new part starts where the recording was interrupted (display off, no signal). */
export type Track = TrackFix[][];

/** A position less certain than this says little about the way. */
const MAX_ACCURACY_M = 50;
/** Positions closer than this are the noise of a standing GPS. */
const MIN_STEP_M = 8;
/** 90 km/h: a jump of the GPS, not a bicycle. */
const MAX_SPEED_MS = 25;
/** Positions come every few seconds; this far apart nobody knows the way between them. */
const GAP_M = 150;
/** Slower is standing, or pushing the bike around a shop. */
const MOVING_MS = 0.7;

const at = (f: TrackFix): LngLat => [f[0], f[1]];
const last = (t: Track): TrackFix | undefined => t[t.length - 1]?.[t[t.length - 1].length - 1];
const round = (n: number, d: number) => Number(n.toFixed(d));

/** Adds a position to the track (in place: a long ride has thousands); false when it says nothing new. */
export function addFix(track: Track, p: LngLat, accuracy: number, t: number): boolean {
  if (accuracy > MAX_ACCURACY_M) return false;
  const fix: TrackFix = [round(p[0], 6), round(p[1], 6), round(t, 1)];
  const prev = last(track);
  if (!prev) {
    track.push([fix]);
    return true;
  }
  const step = haversine(at(prev), p);
  const dt = t - prev[2];
  if (dt <= 0 || step < Math.max(MIN_STEP_M, Math.min(30, accuracy)) || step / dt > MAX_SPEED_MS) return false;
  if (step > GAP_M) track.push([fix]);
  else track[track.length - 1].push(fix);
  return true;
}

/** The track stored before the page was closed, and what came after it was opened again. */
export function joinTracks(before: Track, after: Track): Track {
  const a = last(before);
  const b = after[0]?.[0];
  if (!a || !b) return [...before, ...after];
  if (haversine(at(a), at(b)) > GAP_M) return [...before, ...after];
  return [...before.slice(0, -1), [...before[before.length - 1], ...after[0]], ...after.slice(1)];
}

export interface TrackSummary {
  /** Metres of the recorded parts; the missing ones are not guessed. */
  distance: number;
  /** Seconds without stops. */
  moving: number;
  /** Seconds from the first to the last position. */
  elapsed: number;
  /** Interruptions of the recording. */
  gaps: number;
}

export function trackSummary(track: Track): TrackSummary {
  let distance = 0;
  let moving = 0;
  for (const part of track)
    for (let i = 1; i < part.length; i++) {
      const step = haversine(at(part[i - 1]), at(part[i]));
      const dt = part[i][2] - part[i - 1][2];
      distance += step;
      if (dt > 0 && step / dt >= MOVING_MS) moving += dt;
    }
  const end = last(track);
  return { distance, moving, elapsed: end ? end[2] - track[0][0][2] : 0, gaps: Math.max(0, track.length - 1) };
}

/** Lines for the map; a part with a single position has none. */
export const trackLines = (track: Track): LngLat[][] => track.filter((p) => p.length > 1).map((p) => p.map(at));

/** About `max` points, enough for a small picture of the ride. */
export function thinLines(lines: LngLat[][], max: number): LngLat[][] {
  const step = Math.max(1, Math.ceil(lines.reduce((n, l) => n + l.length, 0) / max));
  return lines.map((l) => l.filter((_, i) => i % step === 0 || i === l.length - 1));
}

/** The same way with only the points that shape it; none left out is farther than `tolerance` metres from the line (Douglas–Peucker). */
export function simplifyLine(line: LngLat[], tolerance: number): LngLat[] {
  if (line.length < 3) return line;
  const { project } = makeLocalProjection(line[0][1]);
  const xy = line.map(project);
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const todo: Array<[number, number]> = [[0, line.length - 1]];
  while (todo.length) {
    const [from, to] = todo.pop()!;
    const [ax, ay] = xy[from];
    const [dx, dy] = [xy[to][0] - ax, xy[to][1] - ay];
    const len2 = dx * dx + dy * dy;
    let far = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const [px, py] = [xy[i][0] - ax, xy[i][1] - ay];
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const off = Math.hypot(px - t * dx, py - t * dy);
      if (off > far) [far, at] = [off, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    todo.push([from, at], [at, to]);
  }
  return line.filter((_, i) => keep[i]);
}
