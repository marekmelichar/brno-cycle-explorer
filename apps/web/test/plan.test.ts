import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { haversine } from '@bce/geo';
import type { LngLat } from '@bce/shared';
import { carFreeShare, labelPoints, shownVariants, variantBadges, variantDifference, variantTitle } from '../src/services/variant';

// the store looks for the browser storage when it is created
const mem = new Map<string, string>();
vi.stubGlobal('window', { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
const { canRoute, isAddingPoints, routeColorModeOf, useAppStore } = await import('../src/store/useAppStore');

const noise = (quietShare: number, loudShare: number) => ({ quietShare, loudShare }) as never;
const t = ((k: string, o?: { defaultValue?: string }) => ({ 'variantBadge.shortest': 'nejkratší', 'variantBadge.quietest': 'nejtišší', 'variantBadge.and': ' a ', 'variantName.brouter_trekking': 'Vyvážená' })[k] ?? o?.defaultValue ?? k) as unknown as TFunction;

describe('names of route variants', () => {
  it('gives a badge only for a clear difference', () => {
    const b = variantBadges([
      { id: 'a', distance: 5000, gain: 80, noise: noise(0.6, 0.1) },
      { id: 'b', distance: 5050, gain: 40, noise: noise(0.58, 0.1) },
      { id: 'c', distance: 7000, gain: 45, noise: noise(0.2, 0.4) },
    ]);
    // 1 % shorter, 2 points quieter and 5 m less climbing are not worth a name
    expect([...b.values()].flat()).toEqual([]);
    const clear = variantBadges([
      { id: 'a', distance: 5000, gain: 80, noise: noise(0.8, 0) },
      { id: 'b', distance: 6000, gain: 40, noise: noise(0.2, 0.3) },
    ]);
    expect(clear.get('a')).toEqual(['shortest', 'quietest']);
    expect(clear.get('b')).toEqual(['flattest']);
  });

  it('does not compare a single variant, nor climbing with missing heights', () => {
    expect(variantBadges([{ id: 'a', distance: 5000, gain: 10 }]).get('a')).toEqual([]);
    expect(variantBadges([{ id: 'a', distance: 5000, gain: 10 }, { id: 'b', distance: 5000, gain: null }]).get('a')).toEqual([]);
  });

  it('names a variant by its badges, otherwise by its character', () => {
    const c = { variant: 'x', variantCode: 'brouter.trekking', alternative: 0 };
    expect(variantTitle(c, ['shortest', 'quietest'], t)).toBe('Nejkratší a nejtišší');
    expect(variantTitle(c, [], t)).toBe('Vyvážená');
    expect(variantTitle({ ...c, alternative: 1 }, [], t)).toBe('Vyvážená 2');
    expect(variantTitle({ variant: 'Valhalla 1', alternative: 0 }, [], t)).toBe('Valhalla 1');
  });
});

describe('choosing between variants', () => {
  const say = ((k: string, o?: object) => `${k.replace('planner.diff.', '')} ${Object.values(o ?? {}).join()}`) as unknown as TFunction;
  const exposure = (car_free: number, road: number, unknown = 0) => ({ car_free, lane: 0, calm: 0, road, unknown });

  it('says how much is off the traffic, and admits what is not known', () => {
    expect(carFreeShare(exposure(620, 380))).toEqual({ pct: 62, atLeast: false });
    expect(carFreeShare(exposure(620, 280, 100))).toEqual({ pct: 62, atLeast: true });
    expect(carFreeShare(exposure(0, 0))).toEqual({ pct: 0, atLeast: false });
  });

  it('names only noticeable differences, in agreement with the shown minutes', () => {
    const chosen = { duration: 660, gain: 11, exposure: exposure(1000, 260) };
    expect(variantDifference({ duration: 600, gain: 27, exposure: exposure(20, 0) }, chosen, say)).toBe('Faster 1, moreClimb 16, lessRoad 300 m');
    expect(variantDifference({ duration: 655, gain: 15, exposure: exposure(900, 200) }, chosen, say)).toBe('');
    // no word about roads when a part of the way is not known, nor about climbing without heights
    expect(variantDifference({ duration: 780, gain: null, exposure: exposure(20, 900, 500) }, chosen, say)).toBe('Slower 2');
  });

  it('shows three, or all when the chosen one is further down', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => ({ c: { id } }));
    expect(shownVariants(list, 'a')).toHaveLength(3);
    expect(shownVariants(list, 'd')).toHaveLength(4);
    expect(shownVariants(list, null)).toHaveLength(3);
  });

  it('puts the labels where the lines are apart', () => {
    const straight: LngLat[] = [[16.6, 49.2], [16.64, 49.2]];
    const detour: LngLat[] = [[16.6, 49.2], [16.62, 49.21], [16.64, 49.2]];
    const [a, b] = labelPoints([straight, detour]);
    expect(b[0]).toBeCloseTo(16.62, 2);
    expect(b[1]).toBeGreaterThan(49.209);
    expect(haversine(a, b)).toBeGreaterThan(500);
    expect(labelPoints([straight])[0][0]).toBeCloseTo(16.62, 2);
  });

  it('colours by cars only a calculated route', () => {
    const route = (kind: 'calculated' | 'gpx') => ({ kind, name: 'x', lines: [], elevations: null });
    expect(routeColorModeOf({ routeColorMode: 'cars', activeRoute: route('calculated') })).toBe('cars');
    expect(routeColorModeOf({ routeColorMode: 'cars', activeRoute: route('gpx') })).toBe('smart');
    expect(routeColorModeOf({ routeColorMode: 'slope', activeRoute: route('gpx') })).toBe('slope');
  });
});

describe('moving between screens', () => {
  const s = () => useAppStore.getState();
  beforeEach(() => s().set({ tab: 'map', tripOpen: false, activeRoute: null, waypoints: [], roundTrip: false, plannerMode: 'auto', planEdit: false, menuFrom: { tab: 'map', trip: false } }));

  it('the menu returns to where it was opened, tools return to the menu', () => {
    s().set({ activeRoute: { kind: 'calculated', name: 'x', lines: [], elevations: null } });
    s().openPlanner(false);
    s().openTrip();
    s().openMenu();
    expect([s().tab, s().tripOpen]).toEqual(['menu', false]);
    s().setTab('stairs');
    s().back();
    expect(s().tab).toBe('menu');
    s().back();
    expect([s().tab, s().tripOpen]).toEqual(['planner', true]);
  });

  it('never loops between a tool and the menu', () => {
    s().setTab('gpx');
    s().openMenu();
    s().back();
    expect(s().tab).toBe('gpx');
    s().back();
    s().back();
    expect(s().tab).toBe('map');
  });

  it('taps on the map add points only while planning', () => {
    expect(isAddingPoints(s())).toBe(false); // home
    s().openPlanner(true);
    expect(isAddingPoints(s())).toBe(true);
    s().addWaypoint([16.6, 49.2]);
    expect(isAddingPoints(s())).toBe(true);
    s().addWaypoint([16.61, 49.2]);
    expect(canRoute(s())).toBe(true);
    expect(isAddingPoints(s())).toBe(false); // the route is shown: a stray tap must not change it
    s().openPlanner(true);
    expect(isAddingPoints(s())).toBe(true);
    s().addWaypoint([16.62, 49.2]);
    expect(isAddingPoints(s())).toBe(true); // more stops in a row
  });

  it('turns the route around', () => {
    s().addWaypoint([16.6, 49.2], 'A');
    s().addWaypoint([16.61, 49.2], 'B');
    s().reverseWaypoints();
    expect(s().waypoints.map((w) => w.name)).toEqual(['B', 'A']);
    expect(s().routeDirty).toBe(true);
  });
});
