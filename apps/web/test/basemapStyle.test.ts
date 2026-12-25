import { describe, expect, it } from 'vitest';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { pickableBasemaps, resolveBasemap } from '../src/features/map/basemaps';
import { CYCLING_NIGHT, TOPO } from '../src/features/map/topoStyle';
import { DEFAULT_BASEMAPS } from '../../api/src/config';
import { applyCyclingVariant, lineHalo, overlayAnchor, styleForBasemap } from '../src/features/map/basemapStyle';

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
  const out = applyCyclingVariant(base);

  it('keeps every layer, in order, and does not mutate the input', () => {
    expect(out.layers.map((l) => l.id)).toEqual(base.layers.map((l) => l.id));
    expect(byId(base, 'road_motorway').paint['line-color']).toBe('#fc8');
  });

  it('neutralises roads but keeps other paint properties', () => {
    expect(byId(out, 'road_motorway').paint['line-color']).toBe('#ffffff');
    expect(byId(out, 'road_motorway_casing').paint['line-width']).toBe(3);
    expect(byId(out, 'road_motorway_casing').paint['line-color']).not.toBe('#e9ac77');
  });

  it('hides clutter: 3D buildings, one-way arrows, minor POIs', () => {
    for (const id of ['building-3d', 'road_one_way_arrow', 'poi_r20']) expect(byId(out, id).layout.visibility).toBe('none');
    for (const id of ['poi_r1', 'poi_transit', 'label_city']) expect(byId(out, id).layout?.visibility).not.toBe('none');
  });

  it('is applied only to basemaps with the cycling variant', () => {
    const plain = { id: 'x', label: 'x', url: 'u', dark: false };
    expect(styleForBasemap(base, plain)).toBe(base);
    expect(styleForBasemap(base, { ...plain, variant: 'cycling' })).not.toBe(base);
  });

  it('has a night sheet of its own, without the light colours', () => {
    const night = { id: 'x', label: 'x', url: 'u', dark: true, variant: 'cycling' as const };
    const dark = styleForBasemap(base, night);
    expect(byId(dark, 'background').paint['background-color']).toBe(CYCLING_NIGHT.land);
    expect(byId(dark, 'road_motorway').paint['line-color']).toBe(CYCLING_NIGHT.road);
    expect(byId(dark, 'label_city').paint['text-color']).toBe(CYCLING_NIGHT.ink);
    expect(lineHalo(night)).toBe(CYCLING_NIGHT.halo);
    expect(lineHalo({ ...night, dark: false })).toBeNull();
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
    expect(pick(null, false)).toBe('bce-cycling');
    expect(pick('bce-topo', true)).toBe('bce-topo-night');
    expect(pick(null, true)).toBe('bce-cycling-night');
    expect(pick('bce-topo-night', false)).toBe('bce-topo');
    expect(pick('ofm-positron', true)).toBe('ofm-positron');
    expect(pick('gone', false)).toBe('bce-cycling');
    expect(resolveBasemap([], null, 'x', true)).toBeNull();
  });

  it('does not offer the night sheet on its own', () => {
    expect(pickableBasemaps(DEFAULT_BASEMAPS).map((b) => b.id)).toEqual(['bce-cycling', 'bce-topo', 'ofm-liberty', 'ofm-positron', 'ofm-dark']);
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
