import { beforeEach, describe, expect, it, vi } from 'vitest';
import { destination } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import type { UrbanSpot } from '../src/features/map/urbanSpots';
import { viaOptions } from '../src/services/viaSpots';

const mem = new Map<string, string>();
vi.stubGlobal('window', { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
const { canAddSpot, hasEnd, isEditingPlan, isLoopPlan, useAppStore } = await import('../src/store/useAppStore');

const START: LngLat = [16.6, 49.2];
const east = (d: number, north = 0) => destination(destination(START, 90, d), 0, north);
const wp = (id: string, position: LngLat, spot = false) => ({ id, position, name: id, ...(spot ? { spot } : {}) });
const spot = (name: string, position: LngLat, approximate = false): UrbanSpot => ({ name, position, approximate, type: 'pumptrack', surface: 'asphalt', difficulty: null, source: '' });
const names = () => useAppStore.getState().waypoints.map((w) => w.name);

beforeEach(() => useAppStore.setState({ waypoints: [], roundTrip: false, plannerMode: 'auto', planEdit: false, routeDirty: false }));

describe('leading the route through spots', () => {
  it('needs a start', () => {
    useAppStore.getState().addSpot(east(500), 'x');
    expect(names()).toEqual([]);
  });

  it('puts the spot between start and end, never after the end', () => {
    useAppStore.setState({ waypoints: [wp('A', START), wp('B', east(2000))] });
    useAppStore.getState().addSpot(east(2300), 'behind');
    useAppStore.getState().addSpot(east(500), 'near');
    expect(names()).toEqual(['A', 'near', 'behind', 'B']);
    expect(useAppStore.getState().routeDirty).toBe(true);
  });

  it('without an end the ride goes on from the last spot, and choosing goes on too', () => {
    useAppStore.setState({ waypoints: [wp('A', START)] });
    useAppStore.getState().addSpot(east(1000), 'one');
    useAppStore.getState().addSpot(east(2000), 'two');
    expect(names()).toEqual(['A', 'one', 'two']);
    expect(isEditingPlan(useAppStore.getState())).toBe(true);
    expect(hasEnd(useAppStore.getState())).toBe(true);
  });

  it('a loop keeps its length with spots, not with other points', () => {
    const waypoints = [wp('A', START), wp('s', east(900), true)];
    expect(isLoopPlan({ roundTrip: true, waypoints })).toBe(true);
    expect(hasEnd({ roundTrip: true, waypoints })).toBe(false);
    expect(isLoopPlan({ roundTrip: true, waypoints: [...waypoints, wp('B', east(1500))] })).toBe(false);
    expect(isLoopPlan({ roundTrip: false, waypoints })).toBe(false);
    expect(isLoopPlan({ roundTrip: true, waypoints: [] })).toBe(false);
  });

  it('stops at ten spots', () => {
    useAppStore.setState({ waypoints: [wp('A', START)] });
    for (let i = 1; i <= 12; i++) useAppStore.getState().addSpot(east(i * 100), String(i));
    expect(names()).toHaveLength(11);
    expect(canAddSpot(useAppStore.getState())).toBe(false);
  });

  it('offers spots by the detour, without those known only roughly, and does not reorder after a choice', () => {
    const spots = [spot('far', east(1000, 3000)), spot('on the way', east(1000)), spot('rough', east(1000), true)];
    const plan = [wp('A', START), wp('B', east(2000))];
    const before = viaOptions(spots, plan, false);
    expect(before.detour).toBe(true);
    expect(before.list.map((o) => o.spot.name)).toEqual(['on the way', 'far']);
    expect(before.list[0].distance).toBeLessThan(5);
    expect(viaOptions(spots, [plan[0], wp('far', spots[0].position, true), plan[1]], false)).toEqual(before);
    const single = viaOptions(spots, [plan[0]], true);
    expect(single.detour).toBe(false);
    expect(single.list[0].distance).toBeCloseTo(1300, -1);
  });
});
