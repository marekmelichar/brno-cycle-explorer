import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyPlace } from '../src/services/places';
import type { SavedRoute } from '../src/store/useAppStore';

const mem = new Map<string, string>();
let full = false;
const localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full && v.includes('"big"')) throw new Error('QuotaExceededError');
    mem.set(k, v);
  },
  removeItem: (k: string) => mem.delete(k),
};
vi.stubGlobal('localStorage', localStorage);
vi.stubGlobal('window', { localStorage });
const { useAppStore: store } = await import('../src/store/useAppStore');
const { backupText, mergeBackup, parseBackup, restoreBackup } = await import('../src/services/backup');

const home: MyPlace = { id: 'home', kind: 'home', name: null, position: [16.6, 49.2] };
const pub: MyPlace = { id: 'p1', kind: 'other', name: 'Hospoda', position: [16.61, 49.21] };
const route = (id: string, day: number): SavedRoute => ({
  id,
  name: `Trasa ${id}`,
  savedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  kind: 'calculated',
  lines: [[[16.6, 49.2], [16.61, 49.21], [16.62, 49.22]]],
  waypoints: [{ id: 'a', name: 'Start', position: [16.6, 49.2], autoName: true }],
  elevations: [200, null, 210],
  distance: 2500,
  osm: [{ from: 0, to: 2500, tags: { highway: 'cycleway' } }],
  turns: [{ i: 1, kind: 'roundabout', exit: 2 }],
});
const initial = store.getState();
const reset = () => store.setState(initial, true);
/** A good file with some of its data changed. */
const file = (data: object, top: object = {}) => {
  const f = JSON.parse(backupText('cs'));
  return JSON.stringify({ ...f, ...top, data: { ...f.data, ...data } });
};

beforeEach(() => {
  full = false;
  reset();
});

describe('backup file', () => {
  it('brings places, routes and settings to a new phone unchanged', () => {
    store.getState().set({ places: [home, pub], savedRoutes: [route('r1', 1)], night: false, rideType: 'sport', showCycleTrails: true, sidebarWidth: 555, sidebarOpen: false, legendOpen: true, fullscreen: true });
    const text = backupText('en', new Date('2026-12-26T10:00:00Z'));
    reset();
    const b = parseBackup(text);
    expect(b).toMatchObject({ savedAt: '2026-12-26T10:00:00.000Z', lang: 'en' });
    restoreBackup(b);
    const s = store.getState();
    expect(s.places.find((p) => p.id === 'home')).toEqual(home);
    expect(s.places.find((p) => p.id === 'p1')).toEqual(pub);
    expect(s.savedRoutes).toEqual([route('r1', 1)]);
    expect(s).toMatchObject({ night: false, rideType: 'sport', showCycleTrails: true });
    // the layout of the window belongs to the device
    expect(s).toMatchObject({ sidebarWidth: 400, sidebarOpen: true, legendOpen: false, fullscreen: false });
  });

  it('every kept setting survives the trip', () => {
    const kept = Object.keys(JSON.parse(backupText('cs')).data).filter((k) => k !== 'places' && k !== 'savedRoutes');
    expect(Object.keys(parseBackup(backupText('cs')).settings).sort()).toEqual(kept.sort());
  });

  it('adds to what is here and does not erase a place that the backup lacks', () => {
    const text = file({ places: [{ ...home, position: null }, { ...pub, name: 'Nová hospoda' }], savedRoutes: [route('old', 1)] });
    store.getState().set({ places: [home, pub], savedRoutes: [route('here', 5)] });
    restoreBackup(parseBackup(text));
    expect(store.getState().places).toEqual([home, { ...pub, name: 'Nová hospoda' }]);
    expect(store.getState().savedRoutes.map((r) => r.id)).toEqual(['here', 'old']);
  });

  it('says how many routes do not fit and keeps the newest', () => {
    const b = parseBackup(file({ savedRoutes: Array.from({ length: 8 }, (_, i) => route(`f${i}`, i + 1)) }));
    store.getState().set({ savedRoutes: Array.from({ length: 4 }, (_, i) => route(`h${i}`, i + 20)) });
    const m = mergeBackup(b, store.getState());
    expect(m.left).toEqual({ places: 0, routes: 2 });
    expect(m.state.savedRoutes.at(-1)!.id).toBe('f2');
  });

  it('refuses other files and backups of a newer app', () => {
    for (const bad of ['', '{', '[]', 'null', '{"type":"FeatureCollection"}', JSON.stringify({ ...JSON.parse(backupText('cs')), data: [] })]) expect(() => parseBackup(bad)).toThrow('not_backup');
    expect(() => parseBackup(file({}, { version: 2 }))).toThrow('newer');
    expect(() => parseBackup(file({}, { settingsVersion: 99 }))).toThrow('newer');
  });

  it('leaves out damaged values', () => {
    const b = parseBackup(
      file({
        places: [{ ...home, position: [999, 49] }, 'x', { ...pub, kind: 'nope' }],
        savedRoutes: [{ ...route('a', 1), lines: [[['x', 1]]] }, { ...route('b', 2), osm: [{}], turns: [{ i: 99, kind: 'left' }], elevations: ['x'] }],
        rideType: 'rocket',
        overlayOpacity: 'full',
        matchOptions: { tolerance: null },
        evil: true,
      }),
    );
    expect(b.places).toEqual([]);
    expect(b.routes).toHaveLength(1);
    expect(b.routes[0]).toMatchObject({ id: 'b', osm: null, turns: null, elevations: null });
    for (const k of ['rideType', 'overlayOpacity', 'matchOptions', 'evil']) expect(b.settings).not.toHaveProperty(k);
  });

  it('changes nothing when the browser has no room', () => {
    store.getState().set({ savedRoutes: [route('here', 5)] });
    const b = parseBackup(file({ savedRoutes: [route('big', 1)], night: false }));
    full = true;
    expect(() => restoreBackup(b)).toThrow('Quota');
    expect(store.getState().savedRoutes.map((r) => r.id)).toEqual(['here']);
    expect(store.getState().night).toBe(true);
    expect(mem.get('bce-settings-v1')).not.toContain('"big"');
  });
});
