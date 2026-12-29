import type { Track } from '@bce/geo';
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
  /** A few points for the small picture in the list. */
  shape: LngLat[][];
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
}

/* IndexedDB: a long ride has thousands of points and localStorage only about 5 MB for everything.
   The tracks are apart from the numbers, so the list does not read them. */
let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('bce-rides', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('rides', { keyPath: 'id' });
      r.result.createObjectStore('tracks');
      r.result.createObjectStore('live', { keyPath: 'id' });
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

async function run<T>(mode: IDBTransactionMode, work: (store: (name: 'rides' | 'tracks' | 'live') => IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(['rides', 'tracks', 'live'], mode);
    const req = work((n) => tx.objectStore(n));
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

export const rideDb = {
  list: () => run<RideLog[]>('readonly', (s) => s('rides').getAll()),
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
    }),
  live: () => run<LiveRide[]>('readonly', (s) => s('live').getAll()),
  putLive: (r: LiveRide) => run<void>('readwrite', (s) => void s('live').put(r)),
  dropLive: (id: string) => run<void>('readwrite', (s) => void s('live').delete(id)),
};
