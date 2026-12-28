import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LngLat } from '@bce/shared';
import { LEGEND_CITY_TYPES, legendParts } from '../src/services/legend';
import { DEFAULT_PLACES, MAX_PLACES, estimateRide, loopStart, profilePath, routeDestination, type MyPlace } from '../src/services/places';
import { LOOP_KM, LOOP_MINUTES, loopKm, loopMinutes } from '../src/services/rideDay';

// the store reads window.localStorage when it is created
const mem = new Map<string, string>();
const localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
vi.stubGlobal('localStorage', localStorage);
vi.stubGlobal('window', { localStorage });
const { useAppStore: store } = await import('../src/store/useAppStore');

const A: LngLat = [16.6, 49.2];
const B: LngLat = [16.62, 49.21];
const work: MyPlace = { id: 'work', kind: 'work', name: null, position: B };

const OFF = { showInfra: false, showCycleRoutes: false, showCycleSurface: false, showCyclePoi: false };

describe('map layers', () => {
  it('the app starts with the marked cycle routes and no other layer', () => {
    const { showCycleRoutes, ...s } = store.getState();
    expect(showCycleRoutes).toBe(true);
    expect(s).toMatchObject({ showInfra: false, showCycleSurface: false, showCyclePoi: false, showCycleSpots: false, showCycleTrails: false, showNoise: false, showTraffic: false, hillshade: false, terrain3d: false, basemapId: null });
  });
  it('the legend explains only what is switched on', () => {
    const { visibleCategories } = store.getState();
    const legend = (on: Partial<typeof OFF>, ready = true) => legendParts({ ...OFF, ...on, visibleCategories }, ready);
    expect(legend({ showInfra: true }).city).toHaveLength(LEGEND_CITY_TYPES);
    expect(legend({ showInfra: true })).toMatchObject({ routes: false, surface: false, stops: false, spots: false, trails: false });
    expect(legend({ showCycleRoutes: true, showCyclePoi: true })).toEqual({ city: [], routes: true, surface: false, stops: true, spots: false, trails: false });
    expect(legend({ showCycleSurface: true })).toEqual({ city: [], routes: false, surface: true, stops: false, spots: false, trails: false });
    expect(legend({ showCycleSurface: true }, false).surface).toBe(false); // no data, nothing to explain
  });
  it('a hidden line type gives its place in the legend to the next one', () => {
    const all = store.getState().visibleCategories;
    const { city } = legendParts({ ...OFF, showInfra: true, visibleCategories: { ...all, shared_path: false } }, true);
    expect(city).not.toContain('shared_path');
    expect(city).toHaveLength(LEGEND_CITY_TYPES);
  });
});

describe('my places', () => {
  beforeEach(() => store.setState({ places: DEFAULT_PLACES }));

  it('estimates a longer way than the straight line at a city speed', () => {
    const e = estimateRide(A, B); // 1.83 km as the crow flies
    expect(e.distance).toBeGreaterThan(2200);
    expect(e.distance).toBeLessThan(2600);
    expect(e.duration / 60).toBeCloseTo(e.distance / 1000 / 16 * 60, 5);
  });

  it('finds the place a route ends in, not the one it starts from', () => {
    const places = [...DEFAULT_PLACES.filter((p) => p.id !== 'work'), work];
    expect(routeDestination(places, [{ position: A }, { position: B }])?.id).toBe('work');
    expect(routeDestination(places, [{ position: B }, { position: A }])).toBeNull();
    expect(routeDestination(places, [{ position: B }])).toBeNull();
  });

  it('saves over a place with the same id, adds a new one and keeps the limit', () => {
    const { savePlace } = store.getState();
    savePlace(work);
    expect(store.getState().places).toHaveLength(2);
    expect(store.getState().places[1]).toEqual(work);
    for (let i = 0; i < MAX_PLACES + 2; i++) savePlace({ ...work, id: `p-${i}` });
    expect(store.getState().places).toHaveLength(MAX_PLACES);
    expect(JSON.parse(mem.get('bce-settings-v1')!).state.places[1]).toEqual(work);
  });

  it('starts in the night sheet; v6 → v7 switches to it once, a later choice of day stays', async () => {
    const { migrate } = store.persist.getOptions();
    expect(store.getInitialState().night).toBe(true);
    expect(await migrate!({ night: false }, 6)).toMatchObject({ night: true });
    expect(await migrate!({ night: false }, 7)).toMatchObject({ night: false });
  });

  it('v6 → v7 adds empty places and keeps the settings; v7 keeps the places', async () => {
    const { migrate } = store.persist.getOptions();
    expect(await migrate!({ sidebarWidth: 500 }, 6)).toMatchObject({ sidebarWidth: 500, places: DEFAULT_PLACES });
    expect(await migrate!({ places: [work] }, 7)).toMatchObject({ places: [{ id: 'home', position: null }, work] });
  });

  it('v10 → v11: the wall and other places become favourites, home and work stay one each', async () => {
    const { migrate } = store.persist.getOptions();
    const old = [
      { id: 'home', kind: 'wall', name: null, position: A },
      { id: 'work', kind: 'work', name: null, position: null },
      { id: 'wall', kind: 'wall', name: null, position: null },
      { id: 'p-1', kind: 'home', name: 'Doma', position: B },
      { id: 'p-2', kind: 'other', name: 'Hospoda', position: A },
    ];
    expect(((await migrate!({ places: old }, 10)) as { places: MyPlace[] }).places).toEqual([
      { id: 'home', kind: 'home', name: 'Doma', position: B },
      { id: 'work', kind: 'work', name: null, position: null },
      { id: 'p-home', kind: 'other', name: 'Stěna', position: A },
      { id: 'p-2', kind: 'other', name: 'Hospoda', position: A },
    ]);
    expect(await migrate!({ places: 'broken' }, 10)).toMatchObject({ places: DEFAULT_PLACES });
  });

  it('deleting home or work only empties it, a favourite goes away', () => {
    const { savePlace, deletePlace } = store.getState();
    savePlace(work);
    savePlace({ ...work, id: 'p-1', kind: 'other' });
    deletePlace('work');
    deletePlace('p-1');
    expect(store.getState().places).toEqual(DEFAULT_PLACES);
  });

  it('lines start half see-through; v11 changes the old default only', async () => {
    const { migrate } = store.persist.getOptions();
    expect(store.getInitialState()).toMatchObject({ infraOpacity: 0.5, overlayOpacity: 0.5 });
    expect(await migrate!({ infraOpacity: 0.9, overlayOpacity: 1 }, 10)).toMatchObject({ infraOpacity: 0.5, overlayOpacity: 0.5 });
    expect(await migrate!({ infraOpacity: 0.7, overlayOpacity: 0.8 }, 10)).toMatchObject({ infraOpacity: 0.7, overlayOpacity: 0.8 });
    expect(await migrate!({ infraOpacity: 0.9, overlayOpacity: 1 }, 11)).toMatchObject({ infraOpacity: 0.9, overlayOpacity: 1 });
  });

  it('a loop starts from my location unless a place with a position or the map centre is chosen', () => {
    const places = [DEFAULT_PLACES[0], work];
    expect(loopStart(null, places)).toBe('here');
    expect(loopStart('center', places)).toBe('center');
    expect(loopStart('work', places)).toBe(work);
    expect(loopStart('home', places)).toBe('here'); // no position
    expect(loopStart('deleted', places)).toBe('here');
    store.getState().set({ loopFrom: 'center' });
    expect(JSON.parse(mem.get('bce-settings-v1')!).state).not.toHaveProperty('loopFrom');
  });

  it('time and length of a loop are one number', () => {
    expect(LOOP_MINUTES.map(loopKm)).toEqual([8, 16, 24]);
    for (let km = LOOP_KM.min; km <= LOOP_KM.max; km++) expect(loopKm(loopMinutes(km))).toBe(km);
  });
});

describe('profilePath', () => {
  it('spans the box, ignores gaps and does not exaggerate a flat ride', () => {
    expect(profilePath([200, null, 300], 100, 40)).toBe('M0.0 40.0L100.0 0.0');
    expect(profilePath([200, 204], 100, 40)).toBe('M0.0 40.0L100.0 36.0');
    expect(profilePath([200], 100, 40)).toBeNull();
    expect(profilePath(null, 100, 40)).toBeNull();
  });
});
