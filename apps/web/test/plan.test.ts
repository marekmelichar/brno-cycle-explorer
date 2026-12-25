import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { variantBadges, variantTitle } from '../src/services/variant';

// the store looks for the browser storage when it is created
const mem = new Map<string, string>();
vi.stubGlobal('window', { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
const { canRoute, isAddingPoints, useAppStore } = await import('../src/store/useAppStore');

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
