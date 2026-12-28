import { labelFonts } from '../src/features/map/mapFont';
import { describe, expect, it } from 'vitest';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { pickableBasemaps, resolveBasemap } from '../src/features/map/basemaps';
import { BUILT_UP_LAYER, CYCLING, HOUSES_LAYER, WAY_LAYERS } from '../src/features/map/cyclingStyle';
import { INFRA_MIN_ZOOM, infraCasingOpacity, routeEnd } from '../src/features/map/mapLayers';
import { TOPO } from '../src/features/map/topoStyle';
import { DEFAULT_BASEMAPS } from '../../api/src/config';
import { guardShields, lineHalo, overlayAnchor, styleForBasemap } from '../src/features/map/basemapStyle';

const base: StyleSpecification = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'https://example.test/tiles' } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': '#0f0' } },
    { id: 'road_motorway', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': '#fc8' } },
    { id: 'road_motorway_casing', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': '#e9ac77', 'line-width': 3 } },
    { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building' },
    { id: 'road_one_way_arrow', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation' },
    { id: 'poi_r20', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' },
    { id: 'poi_r1', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' },
    { id: 'poi_transit', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi' },
    { id: 'label_city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name}' } },
  ],
};

const byId = (s: StyleSpecification, id: string) => s.layers.find((l) => l.id === id)! as any;

describe('cycling basemap variant', () => {
  const sheet = (dark: boolean) => styleForBasemap(base, { id: 'x', label: 'x', url: 'u', dark, variant: 'cycling' });

  it('is applied only to basemaps with the cycling variant and does not mutate the input', () => {
    expect(styleForBasemap(base, { id: 'x', label: 'x', url: 'u', dark: false })).toBe(base);
    expect(sheet(false)).not.toBe(base);
    expect(byId(base, 'road_motorway').paint['line-color']).toBe('#fc8');
  });

  it('has a day and a night sheet: busy roads told apart, other paint kept', () => {
    for (const [dark, c] of [[false, CYCLING.day], [true, CYCLING.night]] as const) {
      const out = sheet(dark);
      expect(byId(out, 'background').paint['background-color']).toBe(c.land);
      expect(byId(out, 'road_motorway').paint['line-color']).toBe(c.busy);
      expect(byId(out, 'road_motorway_casing').paint).toEqual({ 'line-color': c.roadCasing, 'line-width': 3 });
      expect(byId(out, 'label_city').paint['text-color']).toBe(c.ink);
      expect(lineHalo({ id: 'x', label: 'x', url: 'u', dark, variant: 'cycling' })).toBe(c.halo);
    }
    expect(lineHalo({ id: 'x', label: 'x', url: 'u', dark: true })).toBeNull();
  });

  it('hides clutter: 3D buildings, one-way arrows, icons of places', () => {
    const out = sheet(false);
    expect(byId(out, 'road_one_way_arrow')).toBeUndefined();
    for (const id of ['building-3d', 'poi_r20', 'poi_r1']) expect(byId(out, id).layout.visibility).toBe('none');
    for (const id of ['poi_transit', 'label_city']) expect(byId(out, id).layout?.visibility).not.toBe('none');
  });

  it('names places in Czech, not in English', () => {
    expect(byId(sheet(false), 'label_city').layout['text-field']).toEqual(['coalesce', ['get', 'name:cs'], ['get', 'name']]);
  });

  it('draws the ways for bikes once, above tunnels and under the roads, and the built-up area under them', () => {
    const l = (id: string, type: string, sl: string) => ({ id, type, source: 'o', 'source-layer': sl, filter: ['==', ['get', 'class'], 'track'] }) as unknown as LayerSpecification;
    const liberty = { ...base, layers: [l('wood', 'fill', 'landcover'), l('water', 'fill', 'water'), l('tunnel_minor', 'line', 'transportation'), l('road_service_track', 'line', 'transportation'), l('label', 'symbol', 'place')] };
    const out = styleForBasemap(liberty, { id: 'x', label: 'x', url: 'u', dark: false, variant: 'cycling' });
    expect(out.layers.map((x) => x.id)).toEqual(['wood', BUILT_UP_LAYER, HOUSES_LAYER, 'water', 'tunnel_minor', ...Object.values(WAY_LAYERS), 'road_service_track', 'label']);
    expect(JSON.stringify(byId(out, 'road_service_track').filter)).toContain('["!",["any"');
    expect(overlayAnchor(out.layers)).toBe('label');
  });
});

describe('aerial basemap', () => {
  it('shows photos under the names, without roads and areas', () => {
    const style = { version: 8, glyphs: 'g', sources: { o: { type: 'vector', url: 'x' } }, layers: [
      { id: 'background', type: 'background' },
      { id: 'road', type: 'line', source: 'o', 'source-layer': 'transportation' },
      { id: 'label_town', type: 'symbol', source: 'o', 'source-layer': 'place', layout: { 'text-field': 'x' } },
    ] } as never;
    const basemap = DEFAULT_BASEMAPS.find((b) => b.variant === 'aerial')!;
    const out = styleForBasemap(style, basemap);
    expect(out.layers.map((l) => l.id)).toEqual(['background', 'aerial', 'label_town']);
    expect(out.sources['bce-aerial']).toMatchObject({ type: 'raster', tiles: [basemap.imagery!.url], maxzoom: 20 });
    expect(lineHalo(basemap)).toBeNull();
  });
});

describe('map made of images', () => {
  it('replaces the whole style, keeps its letters and the steps for the stairs panel', () => {
    const style = { version: 8, glyphs: 'g', sources: { openmaptiles: { type: 'vector', url: 'x' } }, layers: [
      { id: 'road', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
      { id: 'label_town', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': 'x' } },
    ] } as never;
    const basemap = DEFAULT_BASEMAPS.find((b) => b.id === 'cyclosm')!;
    const out = styleForBasemap(style, basemap);
    expect(out.glyphs).toBe('g');
    expect(out.layers.map((l) => l.id)).toEqual(['background', 'raster-map', 'steps-data']);
    expect(out.sources['bce-raster']).toMatchObject({ type: 'raster', tiles: [basemap.imagery!.url] });
    // signs of the cycle routes need a font even without any labels in the basemap
    expect(labelFonts({ getStyle: () => out } as never)).toMatchObject({ own: true });
    expect(labelFonts({ getStyle: () => ({ ...out, layers: [] }) } as never)).toBeNull();
    // nothing to go under: our layers are drawn on top
    expect(overlayAnchor(out.layers)).toBeUndefined();
    expect(lineHalo(basemap)).toBeNull();
  });
});

describe('signs with road numbers', () => {
  it('compares the length of a number only where there is one', () => {
    const filter = ['all', ['<=', ['get', 'ref_length'], 6], ['==', ['get', 'a'], 1]];
    const layer = (f: unknown) => ({ id: 'x', type: 'symbol', source: 's', filter: f });
    const out = guardShields({ version: 8, sources: {}, layers: [layer(filter), layer(['all', ['==', ['get', 'a'], 1]])] } as never).layers as { filter: unknown }[];
    expect(out[0].filter).toEqual(['all', ['has', 'ref_length'], ...filter.slice(1)]);
    expect(out[1].filter).toEqual(['all', ['==', ['get', 'a'], 1]]);
  });
});

describe('end of a route', () => {
  it('is its last point; a loop has none', () => {
    expect(routeEnd([[[16.6, 49.2], [16.61, 49.2]], [[16.61, 49.2], [16.62, 49.2]]]).features[0].geometry).toEqual({ type: 'Point', coordinates: [16.62, 49.2] });
    expect(routeEnd([[[16.6, 49.2], [16.62, 49.2], [16.6001, 49.2]]]).features).toEqual([]);
    expect(routeEnd([]).features).toEqual([]);
  });
});

describe('city network by zoom', () => {
  it('draws no casing under the types that are not drawn yet', () => {
    const [, , far, hint, near] = infraCasingOpacity(0.8) as unknown as [string, unknown, unknown[], number, unknown[]];
    expect(far[2]).toEqual(expect.arrayContaining(['contraflow', 'pictogram', 'other', 'unknown']));
    expect(far[2]).not.toContain('separated_path');
    expect(hint).toBe(INFRA_MIN_ZOOM.contraflow);
    expect(near[2]).not.toContain('contraflow');
  });
});

describe('topo basemap', () => {
  const sheet = (dark: boolean) => styleForBasemap(base, { id: 'x', label: 'x', url: 'u', dark, variant: 'topo' });

  it('draws the day and the night sheet from the same style without changing it', () => {
    for (const [dark, c] of [[false, TOPO.day], [true, TOPO.night]] as const) {
      const out = sheet(dark);
      expect(byId(out, 'background').paint['background-color']).toBe(c.land);
      expect(byId(out, 'road_motorway').paint['line-color']).toBe(c.road);
      expect(byId(out, 'road_motorway_casing').paint).toEqual({ 'line-color': c.roadCasing, 'line-width': 3 });
      expect(byId(out, 'label_city').paint).toMatchObject({ 'text-color': c.ink, 'text-halo-color': c.halo });
      expect(byId(out, 'poi_r20').layout.visibility).toBe('none');
    }
    expect(byId(base, 'road_motorway').paint['line-color']).toBe('#fc8');
  });
});

describe('topo layer order', () => {
  it('leaves nothing but labels above the overlays', () => {
    const l = (id: string, type: string, sl: string) => ({ id, type, source: 'o', 'source-layer': sl }) as unknown as LayerSpecification;
    const liberty = { ...base, layers: [l('water', 'fill', 'water'), l('road', 'line', 'transportation'), l('one_way', 'symbol', 'transportation'), l('bridge', 'line', 'transportation'), l('building', 'fill', 'building'), l('label', 'symbol', 'place')] };
    const out = styleForBasemap(liberty, { id: 'x', label: 'x', url: 'u', dark: false, variant: 'topo' }).layers;
    expect(out.map((x) => x.id)).toEqual(['water', 'building', 'road', 'bridge', 'label']);
    expect(overlayAnchor(out)).toBe('label');
  });
});

describe('choice of basemap', () => {
  const pick = (chosen: string | null, night: boolean) => resolveBasemap(DEFAULT_BASEMAPS, chosen, DEFAULT_BASEMAPS[0].id, night)?.id;

  it('switches the topo and cycling sheets with day and night, other basemaps stay', () => {
    expect(pick('bce-cycling', true)).toBe('bce-cycling-night');
    expect(pick('bce-cycling', false)).toBe('bce-cycling');
    expect(pick(null, false)).toBe('cuzk-aerial');
    expect(pick('bce-topo', true)).toBe('bce-topo-night');
    expect(pick(null, true)).toBe('cuzk-aerial');
    expect(pick('bce-topo-night', false)).toBe('bce-topo');
    expect(pick('cyclosm', true)).toBe('cyclosm');
    expect(pick('gone', false)).toBe('cuzk-aerial');
    expect(resolveBasemap([], null, 'x', true)).toBeNull();
  });

  it('does not offer the night sheet on its own', () => {
    expect(pickableBasemaps(DEFAULT_BASEMAPS).map((b) => b.id)).toEqual(['cuzk-aerial', 'bce-cycling', 'bce-topo', 'cyclosm', 'ofm-dark']);
  });
});

describe('overlayAnchor', () => {
  const label = (id: string) => ({ id, type: 'symbol', source: 'o' }) as unknown as LayerSpecification;
  const road = (id: string) => ({ id, type: 'line', source: 'o', 'source-layer': 'transportation' }) as unknown as LayerSpecification;
  it('is the first label when roads lie below it, even with bridges above', () => {
    expect(overlayAnchor([road('road'), label('one_way'), road('bridge'), label('street')])).toBe('one_way');
  });
  it('skips labels that lie below all roads (OpenFreeMap Dark)', () => {
    expect(overlayAnchor([label('water_name'), road('minor'), label('one_way'), road('major'), label('street')])).toBe('street');
  });
  it('copes with styles without roads or labels', () => {
    expect(overlayAnchor([label('a')])).toBe('a');
    expect(overlayAnchor([road('r')])).toBeUndefined();
    expect(overlayAnchor([label('a'), road('r')])).toBeUndefined();
  });
});
