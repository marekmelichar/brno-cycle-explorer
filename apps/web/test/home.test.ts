import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LngLat } from '@bce/shared';
import { LEGEND_CITY_TYPES, MAP_MODES, currentMode, legendParts } from '../src/services/mapModes';
import { DEFAULT_PLACES, MAX_PLACES, estimateRide, profilePath, routeDestination, type MyPlace } from '../src/services/places';

// the store reads window.localStorage when it is created
const mem = new Map<string, string>();
const localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) };
vi.stubGlobal('localStorage', localStorage);
vi.stubGlobal('window', { localStorage });
const { useAppStore: store } = await import('../src/store/useAppStore');

const A: LngLat = [16.6, 49.2];
const B: LngLat = [16.62, 49.21];
const work: MyPlace = { id: 'work', kind: 'work', name: null, position: B };

describe('map modes', () => {
  it('each preset is recognised, a hand-made combination is not', () => {
    for (const m of Object.keys(MAP_MODES) as Array<keyof typeof MAP_MODES>) expect(currentMode(MAP_MODES[m])).toBe(m);
    expect(currentMode({ ...MAP_MODES.commute, showCyclePoi: true })).toBeNull();
  });
  it('the app starts with the marked cycle routes and no other layer', () => {
    const { showCycleRoutes, ...s } = store.getState();
    expect(showCycleRoutes).toBe(true);
    expect(s).toMatchObject({ showInfra: false, showCycleSurface: false, showCyclePoi: false, showCycleSpots: false, showCycleTrails: false, showNoise: false, showTraffic: false, hillshade: false, terrain3d: false, basemapId: null });
  });
  it('the legend explains only what the mode shows', () => {
    const { visibleCategories } = store.getState();
    const legend = (m: keyof typeof MAP_MODES, ready = true) => legendParts({ ...MAP_MODES[m], visibleCategories }, ready);
    expect(legend('commute').city).toHaveLength(LEGEND_CITY_TYPES);
    expect(legend('commute')).toMatchObject({ routes: false, surface: false, stops: false, spots: false, trails: false });
    expect(legend('trip')).toEqual({ city: [], routes: true, surface: false, stops: true, spots: false, trails: false });
    expect(legend('gravel')).toEqual({ city: [], routes: false, surface: true, stops: false, spots: false, trails: false });
    expect(legend('gravel', false).surface).toBe(false); // no data, nothing to explain
  });
  it('a hidden line type gives its place in the legend to the next one', () => {
    const all = store.getState().visibleCategories;
    const { city } = legendParts({ ...MAP_MODES.commute, visibleCategories: { ...all, shared_path: false } }, true);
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
    expect(store.getState().places).toHaveLength(3);
    expect(store.getState().places[1]).toEqual(work);
    for (let i = 0; i < 10; i++) savePlace({ ...work, id: `p-${i}` });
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
    expect(await migrate!({ places: [work] }, 7)).toMatchObject({ places: [work] });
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
