import { beforeEach, describe, expect, it, vi } from 'vitest';
import { destination, samplePoints } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { OFF_ROUTE_MS, advanceRide, cameraMoves, forgetRide, leftRoute, rerouteDue, newRide, readStoredRide, remaining, remainingTargets, rideTargets, storeRide, type Fix, SAVER_AWAKE_MS, saverSleeps } from '../src/services/ride';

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

describe('recalculating from the current place', () => {
  const wp = (d: number) => ({ id: `${d}`, position: east(d, 20), name: '', autoName: false });
  it('leads through what is still ahead', () => {
    const targets = rideTargets(points, [wp(0), wp(500), wp(1500), wp(2000)]);
    expect(targets).toHaveLength(3);
    expect(remainingTargets(points, targets, 100)).toEqual(targets);
    expect(remainingTargets(points, targets, 700)).toEqual(targets.slice(1));
    expect(remainingTargets(points, targets, 1900)).toEqual(targets.slice(2));
    expect(remainingTargets(points, targets, null)).toEqual(targets);
  });
  it('keeps the shape of a loop, which has only a start', () => {
    const targets = rideTargets(points, [wp(0)]);
    expect(targets).toHaveLength(7);
    expect(remainingTargets(points, targets, 1000)).toHaveLength(4);
  });
  it('a loop through spots keeps its shape and takes them in the order of the route', () => {
    const there = samplePoints([[START, east(1000), destination(east(1000), 0, 1000), destination(START, 0, 1000), START]], 25);
    const [first, second] = [east(700, 20), destination(START, 0, 800)];
    const targets = rideTargets(there, [wp(0), { ...wp(0), position: second, spot: true }, { ...wp(0), position: first, spot: true }]);
    expect(targets).toHaveLength(9);
    expect(targets.indexOf(first)).toBeGreaterThan(-1);
    expect(targets.indexOf(first)).toBeLessThan(targets.indexOf(second));
    expect(remainingTargets(there, targets, 2000)).not.toContain(first);
    expect(remainingTargets(there, targets, 2000)).toContain(second);
  });
  it('a round trip through more points ends at its start', () => {
    const there = samplePoints([[START, east(1000), START]], 25);
    const targets = rideTargets(there, [wp(0), wp(1000)]);
    expect(targets).toHaveLength(2);
    expect(remainingTargets(there, targets, 1200)).toHaveLength(1);
  });
});

describe('recalculating on its own', () => {
  const p = east(500, 300);
  const base = { offMs: OFF_ROUTE_MS, now: 100_000, p, last: null };
  it('waits a moment, then keeps its distance from the last try', () => {
    expect(rerouteDue(base)).toBe(true);
    expect(rerouteDue({ ...base, offMs: 5000 })).toBe(false);
    expect(rerouteDue({ ...base, last: { at: 80_000, p, ok: false } })).toBe(false);
    expect(rerouteDue({ ...base, last: { at: 60_000, p, ok: false } })).toBe(true);
    expect(rerouteDue({ ...base, last: { at: 60_000, p, ok: true } })).toBe(false); // standing after a new route
    expect(rerouteDue({ ...base, last: { at: 60_000, p: east(400, 300), ok: true } })).toBe(true);
  });
  it('only after leaving the route, not on the way to it nor at the finish', () => {
    const far = advanceRide(newRide(false), points, fix(p));
    expect(leftRoute(far, false)).toBe(false);
    const off = advanceRide(advanceRide(newRide(false), points, fix(east(500))), points, fix(p));
    expect(leftRoute(off, false)).toBe(true);
    expect(leftRoute(off, true)).toBe(false);
    expect(leftRoute({ ...off, signal: 'lost' }, false)).toBe(false);
    expect(leftRoute({ ...off, onRoute: true }, false)).toBe(false);
    // the recalculated route may start farther from the rider than the route is wide
    expect(leftRoute({ ...far, planned: { kind: 'calculated', name: 'x', lines: [], elevations: null } }, false)).toBe(true);
  });
});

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
