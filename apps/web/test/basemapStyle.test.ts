import { describe, expect, it } from 'vitest';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { applyCyclingVariant, overlayAnchor, styleForBasemap } from '../src/features/map/basemapStyle';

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
