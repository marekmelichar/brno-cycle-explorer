import { beforeEach, describe, expect, it, vi } from 'vitest';
import { destination, samplePoints } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { advanceRide, forgetRide, newRide, readStoredRide, remaining, storeRide, type Fix } from '../src/services/ride';

const mem = new Map<string, string>();
vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) });

const START: LngLat = [16.6, 49.2];
const east = (d: number, off = 0) => destination(destination(START, 90, d), 0, off);
const points = samplePoints([[START, east(1000), east(2000)]], 25).map((x) => ({ ...x, e: 200 + x.d / 20 }));
const fix = (p: LngLat, o: Partial<Fix> = {}): Fix => ({ p, accuracy: 8, heading: null, speed: null, ...o });

describe('ride', () => {
  it('moves along the route and points the way of the route when the GPS has no direction', () => {
    const r = advanceRide(newRide(false), points, fix(east(500, 6)));
    expect(r).toMatchObject({ signal: 'ok', onRoute: true });
    expect(r.d).toBeCloseTo(500, -1);
    expect(r.bearing).toBeCloseTo(90, 0);
    expect(advanceRide(r, points, fix(east(510), { heading: 200, speed: 0.3 })).bearing).toBeCloseTo(90, 0);
    expect(advanceRide(r, points, fix(east(510), { heading: 100, speed: 5 })).bearing).toBe(100);
  });
  it('off the route keeps the last place; a bad position changes nothing', () => {
    const r = advanceRide(newRide(false), points, fix(east(500)));
    const off = advanceRide(r, points, fix(east(600, 300)));
    expect(off).toMatchObject({ onRoute: false, d: r.d });
    const weak = advanceRide(r, points, fix(east(1500), { accuracy: 900 }));
    expect(weak).toEqual({ ...r, signal: 'weak' });
  });
  it('the numbers start where the route screen ends and go to zero', () => {
    const trip = { points, distance: 2100, gain: 110 };
    expect(remaining(trip, null)).toEqual({ distance: 2100, gain: 110, finished: false });
    const half = remaining(trip, 1000);
    expect(half.distance).toBeCloseTo(1050, 0);
    expect(half.gain).toBeGreaterThan(50);
    expect(half.gain).toBeLessThan(60);
    expect(remaining(trip, 1980)).toMatchObject({ finished: true });
    expect(remaining({ ...trip, gain: null }, 0).gain).toBeNull();
  });
});

describe('a ride interrupted by the phone', () => {
  const ride = { route: { kind: 'manual' as const, name: 'x', lines: [[START, east(500)]], elevations: null }, waypoints: [], d: 120 };
  beforeEach(() => mem.clear());
  it('comes back, but not the next day, nor after it was ended', () => {
    storeRide(ride);
    expect(readStoredRide()).toMatchObject({ d: 120, route: { name: 'x' } });
    vi.useFakeTimers({ now: Date.now() + 13 * 3600_000 });
    expect(readStoredRide()).toBeNull();
    vi.useRealTimers();
    forgetRide();
    expect(readStoredRide()).toBeNull();
    mem.set('bce-ride', '{broken');
    expect(readStoredRide()).toBeNull();
  });
});
