import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CATEGORIES, CATEGORY_ORDER } from '@bce/shared';
import { SURFACE_CLASSES } from '@bce/geo';
import { CYCLE_COLORS, CYCLE_POI_TYPES, SURFACE_DASH, TRAIL_COLORS, TRAIL_DASH, TRAIL_LEVELS, activePoiTypes, googleMapsUrl, isSpot, osmUrl, parseRoutes, poiFilter, spotName } from '../src/features/map/cycleLayers';

// OKLab distance (×100) under normal vision and simulated dichromacy (Machado et al. 2009, severity 1)
const VISION = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
];
const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
function oklab(hex: string, m: number[]) {
  const v = linear(hex);
  const [r, g, b] = [0, 3, 6].map((i) => Math.min(1, Math.max(0, m[i] * v[0] + m[i + 1] * v[1] + m[i + 2] * v[2])));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const q = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * q - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * q + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * q - 0.808675766 * s];
}
const distance = (a: string, b: string) => Math.min(...VISION.map((m) => 100 * Math.hypot(...oklab(a, m).map((x, i) => x - oklab(b, m)[i]))));
const luminance = (hex: string) => linear(hex).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each([['light', '#f4f2ed'], ['dark', '#0e0e0e']] as const)('cycling layer colours on the %s map', (theme, background) => {
  const colors = CYCLE_COLORS[theme];
  // "unknown" is a deliberate grey; its thin sparse dots tell it apart
  const strong = Object.entries(colors).filter(([k]) => k !== 'unknown');

  it('stand out from the map', () => {
    for (const [k, c] of Object.entries(colors)) expect(contrast(c, background), k).toBeGreaterThan(4);
  });

  it('stay apart from the infrastructure categories, also with colour blindness', () => {
    for (const [k, c] of strong) for (const cat of CATEGORY_ORDER) expect(distance(c, CATEGORIES[cat].color), `${k} vs ${cat}`).toBeGreaterThan(6);
  });

  it('stay apart from each other, also with colour blindness', () => {
    strong.forEach(([k, a], i) => strong.slice(i + 1).forEach(([l, b]) => expect(distance(a, b), `${k} vs ${l}`).toBeGreaterThan(8)));
  });
});

describe.each([['light', '#f4f2ed'], ['dark', '#0e0e0e']] as const)('trail colours on the %s map', (theme, background) => {
  const trails = Object.entries(TRAIL_COLORS[theme]);
  const lines = Object.entries(CYCLE_COLORS[theme]).filter(([k]) => k !== 'unknown');

  it('stand out, stay apart from the other lines and from each other, also with colour blindness', () => {
    trails.forEach(([k, c], i) => {
      expect(contrast(c, background), k).toBeGreaterThan(4);
      for (const cat of CATEGORY_ORDER) expect(distance(c, CATEGORIES[cat].color), `${k} vs ${cat}`).toBeGreaterThan(6);
      for (const [l, other] of lines) expect(distance(c, other), `${k} vs ${l}`).toBeGreaterThan(8);
      for (const [l, other] of trails.slice(i + 1)) expect(distance(c, other), `${k} vs ${l}`).toBeGreaterThan(8);
    });
  });
});

describe('cycling layer helpers', () => {
  it('gives every trail level its own line pattern', () => {
    expect(new Set(TRAIL_LEVELS.map((l) => JSON.stringify(TRAIL_DASH[l]))).size).toBe(TRAIL_LEVELS.length);
  });

  it('tells bike spots from stops and drops names that only repeat the type', () => {
    expect(isSpot('pumptrack')).toBe(true);
    expect(isSpot('pub')).toBe(false);
    for (const n of [undefined, 'Pumptrack', 'pump track', 'PumpTrack']) expect(spotName(n)).toBeUndefined();
    expect(spotName('Pumptrack Vinohrady')).toBe('Pumptrack Vinohrady');
  });

  it('gives every surface class its own line pattern', () => {
    expect(new Set(SURFACE_CLASSES.map((c) => JSON.stringify(SURFACE_DASH[c]))).size).toBe(SURFACE_CLASSES.length);
  });

  it('filters stops by type; types missing in old settings are shown', () => {
    expect(activePoiTypes({})).toEqual([...CYCLE_POI_TYPES]);
    expect(activePoiTypes({ pub: false, cafe: true })).not.toContain('pub');
    expect(poiFilter({ ...Object.fromEntries(CYCLE_POI_TYPES.map((t) => [t, false])), water: true })).toEqual(['in', ['get', 'type'], ['literal', ['water']]]);
  });

  it('reads all routes of a way and survives bad data', () => {
    expect(parseRoutes('[{"ref":"5","network":"ncn"},{"ref":"5005"}]').map((r) => r.ref)).toEqual(['5', '5005']);
    for (const bad of [undefined, 'x', '{}', '[null]']) expect(parseRoutes(bad)).toEqual([]);
  });

  it('builds plain links', () => {
    expect(googleMapsUrl('U Dvou koček / bar?', [16.6, 49.2])).toBe('https://www.google.com/maps/search/U%20Dvou%20ko%C4%8Dek%20%2F%20bar%3F/@49.200000,16.600000,17z');
    expect(osmUrl('node/123')).toBe('https://www.openstreetmap.org/node/123');
    expect(osmUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('saved settings', () => {
  let store: typeof import('../src/store/useAppStore').useAppStore;
  beforeAll(async () => {
    const data = new Map<string, string>();
const localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
    vi.stubGlobal('localStorage', localStorage);
    vi.stubGlobal('window', { localStorage });
    store = (await import('../src/store/useAppStore')).useAppStore;
  });

  it('relief shading is off by default, v8 → v9 turns a saved one off once and keeps the rest', async () => {
    const { migrate } = store.persist.getOptions();
    expect(store.getInitialState().hillshade).toBe(false);
    expect(await migrate!({ hillshade: true, sidebarWidth: 500, night: false }, 8)).toMatchObject({ hillshade: false, sidebarWidth: 500, night: false });
    // turned on again by the user: stays
    expect(await migrate!({ hillshade: true }, 10)).toMatchObject({ hillshade: true });
  });

  it('v4 → v5 keeps the settings and ends with the default layers', async () => {
    const { migrate, version } = store.persist.getOptions();
    expect(version).toBe(11);
    // the old default colours of the route become the new ones, a chosen mode stays
    expect(await migrate!({ routeColorMode: 'smart' }, 7)).toMatchObject({ routeColorMode: 'cars' });
    expect(await migrate!({ routeColorMode: 'slope' }, 7)).toMatchObject({ routeColorMode: 'slope' });
    const s = await migrate!({ showNoise: true, hillshade: true, sidebarWidth: 500 }, 4);
    expect(s).toMatchObject({ showNoise: false, hillshade: false, sidebarWidth: 500, showCycleRoutes: true, showCycleSurface: false, showCyclePoi: false, cyclePoiTypes: {} });
  });

  it('v9 → v10 brings the new default map once; later choices stay', async () => {
    const { migrate, partialize } = store.persist.getOptions();
    const old = { basemapId: 'bce-topo', showCycleRoutes: false, showCyclePoi: true, showTraffic: true, terrain3d: true, night: false, cyclePoiTypes: { pub: false } };
    expect(await migrate!(old, 9)).toMatchObject({ basemapId: null, showInfra: false, showCycleRoutes: true, showCyclePoi: false, showTraffic: false, terrain3d: false, night: false, cyclePoiTypes: { pub: false } });
    expect(await migrate!({ ...old, showInfra: true }, 10)).toMatchObject({ ...old, showInfra: true });
    // the city layer is off by default, so switching it on has to be remembered
    expect(partialize!({ ...store.getState(), showInfra: true })).toMatchObject({ showInfra: true });
  });

  it('bike spots and trails are off by default, also with older settings, and are saved', () => {
    const { merge, partialize } = store.persist.getOptions();
    expect(merge!({ showCyclePoi: true }, store.getInitialState())).toMatchObject({ showCyclePoi: true, showCycleSpots: false, showCycleTrails: false });
    expect(partialize!({ ...store.getState(), showCycleSpots: true, showCycleTrails: true })).toMatchObject({ showCycleSpots: true, showCycleTrails: true });
  });

  it('saves the switches and the filter, not the opened detail', () => {
    store.getState().set({ showCyclePoi: true, cyclePoiTypes: { pub: false }, cycleDetail: { routes: [], way: null, trail: null, poi: null } });
    const saved = JSON.parse(localStorage.getItem('bce-settings-v1')!).state;
    expect(saved).toMatchObject({ showCyclePoi: true, cyclePoiTypes: { pub: false } });
    expect(saved).not.toHaveProperty('cycleDetail');
  });
});
