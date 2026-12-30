import { addFix, joinTracks, thinLines, trackExposure, trackLines, trackSummary, type KnownWay, type Track } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { rideDb, type FullRide, type LiveRide } from './rideDb';

/** Records what is really ridden. Everything stays in this browser. */

/** Shorter is a try of the button, not a ride. */
export const MIN_RIDE_M = 200;
const STORE_EVERY_MS = 10_000;
/** A recording nobody has touched for this long was left by a closed page; a younger one may run in another tab. */
const LEFT_AFTER_MS = 120_000;
const SHAPE_POINTS = 80;

/** What is needed to go on with the recording after the page was closed. */
export type Recording = Pick<LiveRide, 'id' | 'name' | 'startedAt'>;

type Ways = Record<string, KnownWay[]>;
let now: (Recording & { track: Track; ways: Ways; stored: number; ready: Promise<void> | null }) | null = null;

export const currentRecording = (): Recording | null => now && { id: now.id, name: now.name, startedAt: now.startedAt };

export function startRecording(name: string) {
  // randomUUID exists only on https; a phone on the local network of the developer has none
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  now = { id, name, startedAt: Date.now(), track: [], ways: {}, stored: 0, ready: null };
}

/** Goes on with a recording from before a reload; positions may come sooner than the stored part is read. */
export function resumeRecording(r: Recording) {
  const mine = (now = { ...r, track: [] as Track, ways: {} as Ways, stored: Date.now(), ready: null as Promise<void> | null });
  mine.ready = rideDb.live().then((all) => {
    const before = all.find((x) => x.id === r.id);
    if (!before) return;
    mine.track = joinTracks(before.track, mine.track);
    mine.ways = { ...before.ways, ...mine.ways };
  }, () => undefined).then(() => void (mine.ready = null));
}

const store = () => {
  if (!now || now.ready || !now.track.length) return;
  now.stored = Date.now();
  // no room or no storage: said at the end of the ride, when it can be solved
  rideDb.putLive({ ...currentRecording()!, savedAt: now.stored, track: now.track, ways: now.ways }).catch(() => undefined);
};
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && store());

export function recordFix(p: LngLat, accuracy: number) {
  if (!now) return;
  addFix(now.track, p, accuracy, (Date.now() - now.startedAt) / 1000);
  if (Date.now() - now.stored > STORE_EVERY_MS) store();
}

/** A route the rider follows, the planned one or a recalculated one: the kind of the way under the wheels is known from it. */
export function recordWays(key: string, ways: KnownWay[]) {
  if (now) now.ways[key] = ways.map(({ cls, coordinates }) => ({ cls, coordinates }));
}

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

/** Ends the recording. `saved` settles when the ride is in the diary. */
export function finishRecording(): { ride: FullRide; saved: Promise<void> } | null {
  const r = now;
  now = null;
  if (!r) return null;
  if (r.ready) {
    // ended right after a reload: the stored part stays and gets to the diary as a left one
    return null;
  }
  const ride = buildRide(r, r.track, r.ways);
  if (!ride) {
    rideDb.dropLive(r.id).catch(() => undefined);
    return null;
  }
  // the browser may delete the data of a page that is not used; ask it not to
  void navigator.storage?.persist?.().catch(() => false);
  return { ride, saved: rideDb.save(ride) };
}

/** Rides whose page was closed and never came back: they belong to the diary as well. */
export async function rescueRides() {
  for (const live of await rideDb.live()) {
    if (live.id === now?.id || Date.now() - live.savedAt < LEFT_AFTER_MS) continue;
    const ride = buildRide(live, live.track, live.ways);
    await (ride ? rideDb.save(ride) : rideDb.dropLive(live.id));
  }
}
