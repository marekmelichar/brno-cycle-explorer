import { beforeEach, describe, expect, it, vi } from 'vitest';
import { destination } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { cameraMoves, forgetRide, readStoredRide, storeRide, SAVER_AWAKE_MS, saverSleeps } from '../src/services/ride';

const mem = new Map<string, string>();
vi.stubGlobal('sessionStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) });

const START: LngLat = [16.6, 49.2];
const east = (d: number) => destination(START, 90, d);

describe('the map follows the rider', () => {
  it('but not the noise of a standing one', () => {
    const at = { p: START, bearing: 359 };
    expect(cameraMoves(at, { p: east(1), bearing: 2 })).toBe(false);
    expect(cameraMoves(at, { p: east(5), bearing: 359 })).toBe(true);
    expect(cameraMoves(at, { p: START, bearing: 10 })).toBe(true);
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

describe('battery saver screen', () => {
  const calm = { idle: SAVER_AWAKE_MS, turn: 900, problem: false, finished: false };
  it('goes black only when there is nothing to see and nothing to solve', () => {
    expect(saverSleeps(calm)).toBe(true);
    expect(saverSleeps({ ...calm, turn: null })).toBe(true); // a route without turns
    expect(saverSleeps({ ...calm, idle: 3000 })).toBe(false);
    expect(saverSleeps({ ...calm, turn: 150 })).toBe(false);
    expect(saverSleeps({ ...calm, problem: true })).toBe(false);
    expect(saverSleeps({ ...calm, finished: true })).toBe(false);
  });
});
