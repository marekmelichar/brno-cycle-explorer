import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { destination } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import type { FullRide, LiveRide } from '@bce/ride';

const db = vi.hoisted(() => ({ rides: new Map<string, unknown>(), live: new Map<string, unknown>() }));
vi.mock('../src/services/rideDb', () => ({
  rideDb: {
    live: async () => [...db.live.values()],
    putLive: async (r: { id: string }) => void db.live.set(r.id, structuredClone(r)),
    dropLive: async (id: string) => void db.live.delete(id),
    save: async (r: { id: string }) => {
      db.rides.set(r.id, structuredClone(r));
      db.live.delete(r.id);
    },
  },
}));
import { currentRecording, finishRecording, recordFix, recordWays, rescueRides, resumeRecording, startRecording } from '../src/services/rideLog';

const START: LngLat = [16.6, 49.2];
/** Rides east at 5 m/s, a position every 5 seconds. */
const go = (from: number, to: number) => {
  for (let d = from; d <= to; d += 25) {
    recordFix(destination(START, 90, d), 8);
    vi.advanceTimersByTime(5000);
  }
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-29T10:00:00Z') });
  db.rides.clear();
  db.live.clear();
});
afterEach(() => {
  finishRecording();
  vi.useRealTimers();
});

describe('diary of rides', () => {
  it('a finished ride gets there with its numbers, and the recording is gone', async () => {
    startRecording('Domů');
    go(0, 1000);
    expect(db.live.size).toBe(1); // kept on the way
    const done = finishRecording()!;
    await done.saved;
    expect(done.ride).toMatchObject({ name: 'Domů', startedAt: '2026-12-29T10:00:00.000Z', endedAt: '2026-12-29T10:03:20.000Z', moving: 200, gaps: 0, gain: null });
    expect(done.ride.distance).toBeCloseTo(1000, -1);
    expect([db.rides.size, db.live.size]).toEqual([1, 0]);
    expect(currentRecording()).toBeNull();
  });
  it('positions delivered late and at once keep the time of their measuring', () => {
    startRecording('x');
    const t0 = Date.now();
    vi.advanceTimersByTime(420_000);
    for (let k = 0; k <= 20; k++) recordFix(destination(START, 90, k * 25), 8, t0 + k * 5000);
    const { ride } = finishRecording()!;
    expect(ride).toMatchObject({ elapsed: 100, moving: 100, gaps: 0, endedAt: '2026-12-29T10:01:40.000Z' });
    expect(ride.distance).toBeCloseTo(500, -1);
  });
  it('a try of the button is not a ride', () => {
    startRecording('x');
    go(0, 100);
    expect(finishRecording()).toBeNull();
    expect(db.rides.size).toBe(0);
  });
  it('goes on after the page was closed', async () => {
    startRecording('x');
    go(0, 500);
    const r = currentRecording()!;
    const stored = db.live.get(r.id) as LiveRide;
    resumeRecording(r);
    go(525, 800); // sooner than the stored part is read
    await vi.advanceTimersByTimeAsync(0);
    const done = finishRecording()!;
    expect(done.ride.id).toBe(r.id);
    expect(done.ride.distance).toBeGreaterThan(780);
    expect(done.ride.gaps).toBe(0);
    expect(stored.track.flat().length).toBeGreaterThan(5);
  });
  it('knows the kind of the way from the routes followed, also from before a reload', async () => {
    const way = (from: number, to: number) => [destination(START, 90, from), destination(START, 90, to)];
    startRecording('x');
    recordWays('plan', [{ cls: 'car_free', coordinates: way(0, 400) }]);
    go(0, 400);
    resumeRecording(currentRecording()!);
    await vi.advanceTimersByTimeAsync(0);
    recordWays('new', [{ cls: 'road', coordinates: way(400, 600) }]);
    go(425, 800);
    const { cars, distance } = finishRecording()!.ride;
    expect(cars!.car_free).toBeGreaterThan(380);
    expect(cars!.road).toBeGreaterThan(180);
    expect(cars!.unknown).toBeGreaterThan(150);
    expect(Object.values(cars!).reduce((a, b) => a + b, 0)).toBeCloseTo(distance, 3);
  });
  it('without a known route says nothing about cars', () => {
    startRecording('x');
    go(0, 500);
    expect(finishRecording()!.ride.cars).toBeUndefined();
  });
  it('a ride left by a closed page is saved later, one that may run in another tab is not touched', async () => {
    startRecording('x');
    go(0, 500);
    const live = [...db.live.values()][0] as LiveRide;
    await rescueRides();
    expect(db.rides.size).toBe(0); // the one being ridden here
    finishRecording();
    db.rides.clear();
    db.live.set('left', { ...live, id: 'left', savedAt: Date.now() - 60_000 });
    await rescueRides();
    expect(db.rides.size).toBe(0);
    vi.advanceTimersByTime(120_000);
    await rescueRides();
    expect((db.rides.get('left') as FullRide).distance).toBeGreaterThan(400);
    expect(db.live.size).toBe(0);
  });
});
