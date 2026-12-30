import type { ExposureClass, KnownWay, Track } from '@bce/geo';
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
/** The cover photo as bytes: Safari has lost stored blobs before. */
export interface RidePhoto {
  type: string;
  bytes: ArrayBuffer;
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

/* IndexedDB: a long ride has thousands of points and localStorage only about 5 MB for everything.
   The tracks are apart from the numbers, so the list does not read them. */
let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('bce-rides', 2);
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) {
        r.result.createObjectStore('rides', { keyPath: 'id' });
        r.result.createObjectStore('tracks');
        r.result.createObjectStore('live', { keyPath: 'id' });
      }
      if (e.oldVersion < 2) r.result.createObjectStore('photos');
    };
    r.onsuccess = () => {
      const forget = () => (opened = null);
      r.result.onclose = forget; // iOS closes it in the background
      r.result.onversionchange = () => {
        r.result.close();
        forget();
      };
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
  }).catch((e) => {
    opened = null;
    throw e;
  });
  return opened;
}

const STORES = ['rides', 'tracks', 'live', 'photos'] as const;
async function run<T>(mode: IDBTransactionMode, work: (store: (name: (typeof STORES)[number]) => IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORES, mode);
    const req = work((n) => tx.objectStore(n));
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('aborted'));
  });
}

export const rideDb = {
  list: () => run<RideLog[]>('readonly', (s) => s('rides').getAll()),
  /** Tracks of all rides by their id; a big read. */
  async tracks(): Promise<Map<string, Track>> {
    const [ids, tracks] = await Promise.all([run<IDBValidKey[]>('readonly', (s) => s('tracks').getAllKeys()), run<Track[]>('readonly', (s) => s('tracks').getAll())]);
    return new Map(ids.map((id, i) => [String(id), tracks[i] ?? []]));
  },
  async get(id: string): Promise<FullRide | null> {
    const [ride, track] = await Promise.all([run<RideLog | undefined>('readonly', (s) => s('rides').get(id)), run<Track | undefined>('readonly', (s) => s('tracks').get(id))]);
    return ride ? { ...ride, track: track ?? [] } : null;
  },
  /** Also ends the recording of this ride. */
  save: ({ track, ...ride }: FullRide) =>
    run<void>('readwrite', (s) => {
      s('rides').put(ride);
      s('tracks').put(track, ride.id);
      s('live').delete(ride.id);
    }),
  /** Changes a ride that is still there: one deleted meanwhile must not come back. */
  change: (id: string, part: Partial<RideLog>) =>
    run<void>('readwrite', (s) => {
      const r = s('rides').get(id) as IDBRequest<RideLog | undefined>;
      r.onsuccess = () => r.result && s('rides').put({ ...r.result, ...part, updatedAt: new Date().toISOString() });
    }),
  remove: (id: string) =>
    run<void>('readwrite', (s) => {
      s('rides').delete(id);
      s('tracks').delete(id);
      s('photos').delete(id);
    }),
  photo: (id: string) => run<RidePhoto | undefined>('readonly', (s) => s('photos').get(id)),
  /** The photo and its small copy together, or neither; fails when the ride is not stored. */
  setPhoto: (id: string, photo: RidePhoto | null, thumb: string | null) =>
    run<void>('readwrite', (s) => {
      const r = s('rides').get(id) as IDBRequest<RideLog | undefined>;
      r.onsuccess = () => {
        if (!r.result) return r.transaction!.abort();
        s('rides').put({ ...r.result, thumb, updatedAt: new Date().toISOString() });
        if (photo) s('photos').put(photo, id);
        else s('photos').delete(id);
      };
    }),
  live: () => run<LiveRide[]>('readonly', (s) => s('live').getAll()),
  putLive: (r: LiveRide) => run<void>('readwrite', (s) => void s('live').put(r)),
  dropLive: (id: string) => run<void>('readwrite', (s) => void s('live').delete(id)),
};
